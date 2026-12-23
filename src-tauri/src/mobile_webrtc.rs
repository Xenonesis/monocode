//! Desktop WebRTC DataChannel peer manager for direct P2P mobile connections.
//!
//! Signaling (`p2p.offer`, `p2p.answer`, `p2p.ice`) travels exclusively over
//! the existing E2EE relay channel. Every SDP offer/answer carries a SHA-256
//! DTLS certificate fingerprint that is verified in constant time against the
//! SDP `a=fingerprint:sha-256` attribute to prevent MITM attacks by the relay.
//!
//! Payload bytes and decrypted messages are never logged.

use crate::mobile_webrtc::framing::{
    extract_dtls_fingerprint_from_sdp, normalize_fingerprint, verify_dtls_fingerprint,
    FrameReassembler,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;
use webrtc::data_channel::{DataChannel, DataChannelEvent};
use webrtc::peer_connection::{
    PeerConnection, PeerConnectionBuilder, PeerConnectionEventHandler, RTCConfigurationBuilder,
    RTCIceCandidateInit, RTCIceServer, RTCPeerConnectionState, RTCSessionDescription,
};

const MAX_P2P_SESSIONS_TOTAL: usize = 8;
const MAX_P2P_SESSIONS_PER_DEVICE: usize = 2;
const DEFAULT_STUN_URLS: &[&str] = &[
    "stun:stun.l.google.com:19302",
    "stun:stun1.l.google.com:19302",
];

pub mod framing {
    use std::collections::HashMap;
    use std::time::{Duration, Instant};

    pub const WEBRTC_DC_MAX_MESSAGE_BYTES: usize = 16 * 1024;
    pub const WEBRTC_LOGICAL_MAX_MESSAGE_BYTES: usize = 32 * 1024 * 1024;
    pub const WEBRTC_FRAME_HEADER_BYTES: usize = 10;
    pub const WEBRTC_REASSEMBLY_TTL: Duration = Duration::from_secs(30);
    pub const WEBRTC_MAX_PENDING_STREAMS: usize = 16;

    const FRAME_MAGIC: u8 = 0x50; // 'P'
    const FRAME_FLAG_UTF8: u8 = 0x01;

    /// Normalize a SHA-256 DTLS fingerprint into 64 lowercase hex characters.
    pub fn normalize_fingerprint(input: &str) -> Option<String> {
        let trimmed = input.trim();
        let stripped = trimmed
            .strip_prefix("sha-256 ")
            .or_else(|| trimmed.strip_prefix("SHA-256 "))
            .unwrap_or(trimmed);
        let hex: String = stripped
            .chars()
            .filter(|c| *c != ':')
            .map(|c| c.to_ascii_lowercase())
            .collect();
        if hex.len() == 64 && hex.bytes().all(|b| b.is_ascii_hexdigit()) {
            Some(hex)
        } else {
            None
        }
    }

    /// Extract the `a=fingerprint:sha-256 ...` value from an SDP offer or answer.
    pub fn extract_dtls_fingerprint_from_sdp(sdp: &str) -> Option<String> {
        for line in sdp.lines() {
            let trimmed = line.trim();
            if let Some(rest) = trimmed
                .strip_prefix("a=fingerprint:sha-256 ")
                .or_else(|| trimmed.strip_prefix("a=fingerprint:SHA-256 "))
            {
                return normalize_fingerprint(rest);
            }
        }
        None
    }

    /// Constant-time comparison of two SHA-256 DTLS fingerprints.
    pub fn verify_dtls_fingerprint(expected: &str, actual: &str) -> bool {
        let (Some(a), Some(b)) = (
            normalize_fingerprint(expected),
            normalize_fingerprint(actual),
        ) else {
            return false;
        };
        if a.len() != b.len() {
            return false;
        }
        let mut diff = 0u8;
        for (x, y) in a.bytes().zip(b.bytes()) {
            diff |= x ^ y;
        }
        diff == 0
    }

    /// Fragment a UTF-8 message into binary frames matching the mobile wire format:
    /// `[magic:1][flags:1][streamId:4][index:2][total:2][payload...]`.
    pub fn fragment_message(
        stream_id: u32,
        message: &str,
        max_message_bytes: usize,
    ) -> Result<Vec<Vec<u8>>, String> {
        let bytes = message.as_bytes();
        if bytes.len() > WEBRTC_LOGICAL_MAX_MESSAGE_BYTES {
            return Err("P2P message exceeds logical size limit".into());
        }
        let max_payload = max_message_bytes
            .saturating_sub(WEBRTC_FRAME_HEADER_BYTES)
            .max(1);
        let total = bytes.len().div_ceil(max_payload).max(1);
        if total > u16::MAX as usize {
            return Err("P2P message requires too many fragments".into());
        }

        let mut frames = Vec::with_capacity(total);
        for index in 0..total {
            let start = index * max_payload;
            let end = (start + max_payload).min(bytes.len());
            let slice = &bytes[start..end];
            let mut frame = Vec::with_capacity(WEBRTC_FRAME_HEADER_BYTES + slice.len());
            frame.push(FRAME_MAGIC);
            frame.push(FRAME_FLAG_UTF8);
            frame.extend_from_slice(&stream_id.to_be_bytes());
            frame.extend_from_slice(&(index as u16).to_be_bytes());
            frame.extend_from_slice(&(total as u16).to_be_bytes());
            frame.extend_from_slice(slice);
            frames.push(frame);
        }
        Ok(frames)
    }

    struct PendingStream {
        total: usize,
        received: usize,
        total_bytes: usize,
        chunks: Vec<Option<Vec<u8>>>,
        updated_at: Instant,
    }

    pub struct FrameReassembler {
        pending: HashMap<u32, PendingStream>,
        max_logical_bytes: usize,
        ttl: Duration,
    }

    impl Default for FrameReassembler {
        fn default() -> Self {
            Self {
                pending: HashMap::new(),
                max_logical_bytes: WEBRTC_LOGICAL_MAX_MESSAGE_BYTES,
                ttl: WEBRTC_REASSEMBLY_TTL,
            }
        }
    }

    impl FrameReassembler {
        pub fn prune_expired(&mut self) {
            let now = Instant::now();
            self.pending
                .retain(|_, entry| now.duration_since(entry.updated_at) <= self.ttl);
        }

        pub fn push(&mut self, frame: &[u8]) -> Result<Option<String>, String> {
            self.prune_expired();
            if frame.len() < WEBRTC_FRAME_HEADER_BYTES {
                return Err("Malformed P2P frame: shorter than header".into());
            }
            if frame[0] != FRAME_MAGIC {
                return Err("Malformed P2P frame: unexpected magic".into());
            }
            if (frame[1] & FRAME_FLAG_UTF8) == 0 {
                return Err("Unsupported P2P frame flags".into());
            }
            let stream_id = u32::from_be_bytes([frame[2], frame[3], frame[4], frame[5]]);
            let index = u16::from_be_bytes([frame[6], frame[7]]) as usize;
            let total = u16::from_be_bytes([frame[8], frame[9]]) as usize;
            if total == 0 || index >= total {
                return Err("Malformed P2P frame: invalid index".into());
            }

            let payload = &frame[WEBRTC_FRAME_HEADER_BYTES..];
            if total == 1 {
                if payload.len() > self.max_logical_bytes {
                    return Err("P2P message exceeds logical size limit".into());
                }
                let text = String::from_utf8(payload.to_vec())
                    .map_err(|_| "Malformed P2P frame: invalid UTF-8".to_string())?;
                return Ok(Some(text));
            }

            if !self.pending.contains_key(&stream_id) {
                if self.pending.len() >= WEBRTC_MAX_PENDING_STREAMS {
                    return Err("Too many concurrent incomplete P2P messages".into());
                }
                self.pending.insert(
                    stream_id,
                    PendingStream {
                        total,
                        received: 0,
                        total_bytes: 0,
                        chunks: vec![None; total],
                        updated_at: Instant::now(),
                    },
                );
            }

            let entry = self.pending.get_mut(&stream_id).expect("inserted above");
            if entry.total != total {
                self.pending.remove(&stream_id);
                return Err("P2P stream fragment count mismatch".into());
            }
            entry.updated_at = Instant::now();
            if entry.chunks[index].is_none() {
                let next_total = entry.total_bytes.saturating_add(payload.len());
                if next_total > self.max_logical_bytes {
                    self.pending.remove(&stream_id);
                    return Err("P2P stream exceeds logical size limit".into());
                }
                entry.chunks[index] = Some(payload.to_vec());
                entry.total_bytes = next_total;
                entry.received += 1;
            }

            if entry.received < entry.total {
                return Ok(None);
            }

            let completed = self.pending.remove(&stream_id).expect("present");
            let mut merged = Vec::with_capacity(completed.total_bytes);
            for chunk in completed.chunks {
                let bytes = chunk.ok_or_else(|| "P2P stream missing fragment".to_string())?;
                merged.extend_from_slice(&bytes);
            }
            let text = String::from_utf8(merged)
                .map_err(|_| "Malformed P2P frame: invalid UTF-8".to_string())?;
            Ok(Some(text))
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct IceServerParam {
    #[serde(default)]
    urls: Value,
    #[serde(default)]
    username: Option<String>,
    #[serde(default)]
    credential: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct OfferAnswer {
    session_id: String,
    accepted: bool,
    sdp: String,
    fingerprint: String,
}

/// Handles JSON-RPC requests arriving over an authenticated WebRTC DataChannel.
#[async_trait::async_trait]
pub trait DataChannelRequestHandler: Send + Sync {
    async fn handle_request(&self, owner_device_id: &str, request: Value) -> Result<Value, String>;
}

struct PeerSession {
    owner_device_id: String,
    pc: Arc<dyn PeerConnection>,
    remote_fingerprint: String,
}

#[derive(Clone)]
struct DesktopPeerHandler {
    session_id: String,
    owner_device_id: String,
    sessions: Arc<Mutex<HashMap<String, PeerSession>>>,
    request_handler: Arc<Mutex<Option<Arc<dyn DataChannelRequestHandler>>>>,
}

fn format_rpc_response(id: Value, outcome: Result<Value, String>) -> String {
    match outcome {
        Ok(result) => json!({ "id": id, "ok": true, "result": result }).to_string(),
        Err(error) => json!({ "id": id, "ok": false, "error": error }).to_string(),
    }
}

#[async_trait::async_trait]
impl PeerConnectionEventHandler for DesktopPeerHandler {
    async fn on_connection_state_change(&self, state: RTCPeerConnectionState) {
        if matches!(
            state,
            RTCPeerConnectionState::Failed | RTCPeerConnectionState::Closed
        ) {
            let mut map = self.sessions.lock().unwrap_or_else(PoisonError::into_inner);
            map.remove(&self.session_id);
        }
    }

    async fn on_data_channel(&self, dc: Arc<dyn DataChannel>) {
        let owner_device_id = self.owner_device_id.clone();
        let request_handler = Arc::clone(&self.request_handler);
        let next_stream_id = Arc::new(AtomicU32::new(1));
        tokio::spawn(async move {
            let mut reassembler = FrameReassembler::default();
            while let Some(event) = dc.poll().await {
                match event {
                    DataChannelEvent::OnMessage(msg) => {
                        let Ok(Some(text)) = reassembler.push(&msg.data) else {
                            // Never log payload bytes; malformed stream drops cleanly.
                            continue;
                        };
                        let Ok(request) = serde_json::from_str::<Value>(&text) else {
                            continue;
                        };
                        let id = request.get("id").cloned().unwrap_or(Value::Null);
                        let handler = request_handler
                            .lock()
                            .unwrap_or_else(PoisonError::into_inner)
                            .clone();
                        let dc_reply = Arc::clone(&dc);
                        let owner = owner_device_id.clone();
                        let stream_ids = Arc::clone(&next_stream_id);
                        tokio::spawn(async move {
                            let outcome = match handler {
                                Some(h) => h.handle_request(&owner, request).await,
                                None => Err("Desktop P2P handler unavailable".to_string()),
                            };
                            let response_text = format_rpc_response(id, outcome);
                            let stream_id = stream_ids.fetch_add(1, Ordering::Relaxed);
                            let Ok(frames) = framing::fragment_message(
                                stream_id,
                                &response_text,
                                framing::WEBRTC_DC_MAX_MESSAGE_BYTES,
                            ) else {
                                return;
                            };
                            for frame in frames {
                                if dc_reply.send(frame.as_slice().into()).await.is_err() {
                                    break;
                                }
                            }
                        });
                    }
                    DataChannelEvent::OnClose => break,
                    _ => {}
                }
            }
        });
    }
}

#[derive(Default)]
pub struct WebRtcManager {
    sessions: Arc<Mutex<HashMap<String, PeerSession>>>,
    request_handler: Arc<Mutex<Option<Arc<dyn DataChannelRequestHandler>>>>,
}

impl WebRtcManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set_request_handler(&self, handler: Arc<dyn DataChannelRequestHandler>) {
        *self
            .request_handler
            .lock()
            .unwrap_or_else(PoisonError::into_inner) = Some(handler);
    }

    fn parse_ice_servers(param: &Value) -> Vec<RTCIceServer> {
        let mut servers = Vec::new();
        if let Some(arr) = param.as_array() {
            for item in arr {
                if let Ok(parsed) = serde_json::from_value::<IceServerParam>(item.clone()) {
                    let urls: Vec<String> = match parsed.urls {
                        Value::String(s) if !s.is_empty() => vec![s],
                        Value::Array(list) => list
                            .into_iter()
                            .filter_map(|v| v.as_str().map(str::to_string))
                            .filter(|s| !s.is_empty())
                            .collect(),
                        _ => Vec::new(),
                    };
                    if !urls.is_empty() {
                        servers.push(RTCIceServer {
                            urls,
                            username: parsed.username.unwrap_or_default(),
                            credential: parsed.credential.unwrap_or_default(),
                        });
                    }
                }
            }
        }
        if servers.is_empty() {
            servers.push(RTCIceServer {
                urls: DEFAULT_STUN_URLS.iter().map(|s| (*s).to_string()).collect(),
                ..Default::default()
            });
        }
        servers
    }

    pub async fn handle_signal(
        &self,
        owner_device_id: &str,
        method: &str,
        params: Value,
    ) -> Result<Value, String> {
        match method {
            "p2p.offer" => self.handle_offer(owner_device_id, params).await,
            "p2p.answer" => self.handle_answer(owner_device_id, params).await,
            "p2p.ice" => self.handle_ice(owner_device_id, params).await,
            _ => Err("[UNSUPPORTED] Unsupported P2P signaling method.".into()),
        }
    }

    async fn handle_offer(&self, owner_device_id: &str, params: Value) -> Result<Value, String> {
        let session_id = params["sessionId"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty() && s.len() <= 128)
            .ok_or_else(|| "Missing or invalid sessionId".to_string())?
            .to_string();
        let sdp = params["sdp"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Missing offer SDP".to_string())?;
        let expected_fp = params["fingerprint"]
            .as_str()
            .and_then(normalize_fingerprint)
            .ok_or_else(|| "Missing or invalid DTLS SHA-256 fingerprint".to_string())?;
        let sdp_fp = extract_dtls_fingerprint_from_sdp(sdp)
            .ok_or_else(|| "Offer SDP is missing a=fingerprint:sha-256".to_string())?;
        if !verify_dtls_fingerprint(&expected_fp, &sdp_fp) {
            return Err("Offer DTLS fingerprint mismatch; rejected".into());
        }

        // Enforce session limits before allocating a peer connection.
        {
            let mut map = self.sessions.lock().unwrap_or_else(PoisonError::into_inner);
            map.remove(&session_id);
            let device_count = map
                .values()
                .filter(|s| s.owner_device_id == owner_device_id)
                .count();
            if device_count >= MAX_P2P_SESSIONS_PER_DEVICE {
                return Err("Too many concurrent P2P sessions for this device".into());
            }
            if map.len() >= MAX_P2P_SESSIONS_TOTAL {
                return Err("Desktop P2P session limit reached".into());
            }
        }

        let ice_servers = Self::parse_ice_servers(&params["iceServers"]);
        let config = RTCConfigurationBuilder::default()
            .with_ice_servers(ice_servers)
            .build();
        let handler = Arc::new(DesktopPeerHandler {
            session_id: session_id.clone(),
            owner_device_id: owner_device_id.to_string(),
            sessions: Arc::clone(&self.sessions),
            request_handler: Arc::clone(&self.request_handler),
        });
        let pc: Arc<dyn PeerConnection> = Arc::new(
            PeerConnectionBuilder::new()
                .with_configuration(config)
                .with_handler(handler)
                .with_udp_addrs(vec!["0.0.0.0:0"])
                .build()
                .await
                .map_err(|e| format!("Failed to create WebRTC peer connection: {e}"))?,
        );

        let offer = RTCSessionDescription::offer(sdp.to_string())
            .map_err(|e| format!("Invalid offer SDP: {e}"))?;
        pc.set_remote_description(offer)
            .await
            .map_err(|e| format!("Failed to apply remote offer: {e}"))?;
        let answer = pc
            .create_answer(None)
            .await
            .map_err(|e| format!("Failed to create WebRTC answer: {e}"))?;
        pc.set_local_description(answer)
            .await
            .map_err(|e| format!("Failed to set local description: {e}"))?;

        // Give ICE gathering a brief window to populate candidates in the answer SDP.
        tokio::time::sleep(Duration::from_millis(250)).await;
        let local_desc = pc
            .local_description()
            .await
            .ok_or_else(|| "Missing local WebRTC answer SDP".to_string())?;
        let answer_sdp = local_desc.sdp;
        let answer_fp = extract_dtls_fingerprint_from_sdp(&answer_sdp)
            .ok_or_else(|| "Generated answer SDP missing SHA-256 fingerprint".to_string())?;

        {
            let mut map = self.sessions.lock().unwrap_or_else(PoisonError::into_inner);
            map.insert(
                session_id.clone(),
                PeerSession {
                    owner_device_id: owner_device_id.to_string(),
                    pc,
                    remote_fingerprint: sdp_fp,
                },
            );
        }

        serde_json::to_value(OfferAnswer {
            session_id,
            accepted: true,
            sdp: answer_sdp,
            fingerprint: answer_fp,
        })
        .map_err(|e| e.to_string())
    }

    async fn handle_answer(&self, owner_device_id: &str, params: Value) -> Result<Value, String> {
        let session_id = params["sessionId"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Missing sessionId".to_string())?;
        let sdp = params["sdp"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Missing answer SDP".to_string())?;
        let expected_fp = params["fingerprint"]
            .as_str()
            .and_then(normalize_fingerprint)
            .ok_or_else(|| "Missing or invalid DTLS SHA-256 fingerprint".to_string())?;
        let sdp_fp = extract_dtls_fingerprint_from_sdp(sdp)
            .ok_or_else(|| "Answer SDP is missing a=fingerprint:sha-256".to_string())?;
        if !verify_dtls_fingerprint(&expected_fp, &sdp_fp) {
            return Err("Answer DTLS fingerprint mismatch; rejected".into());
        }

        let pc = {
            let map = self.sessions.lock().unwrap_or_else(PoisonError::into_inner);
            let session = map
                .get(session_id)
                .ok_or_else(|| "Unknown P2P sessionId".to_string())?;
            if session.owner_device_id != owner_device_id {
                return Err("P2P session belongs to another device".into());
            }
            if !verify_dtls_fingerprint(&session.remote_fingerprint, &sdp_fp) {
                return Err("Peer DTLS fingerprint changed mid-session; rejected".into());
            }
            Arc::clone(&session.pc)
        };

        let answer = RTCSessionDescription::answer(sdp.to_string())
            .map_err(|e| format!("Invalid answer SDP: {e}"))?;
        pc.set_remote_description(answer)
            .await
            .map_err(|e| format!("Failed to apply remote answer: {e}"))?;
        Ok(json!({ "ok": true }))
    }

    async fn handle_ice(&self, owner_device_id: &str, params: Value) -> Result<Value, String> {
        let session_id = params["sessionId"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Missing sessionId".to_string())?;
        let candidate = params["candidate"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Missing ICE candidate".to_string())?;

        let pc = {
            let map = self.sessions.lock().unwrap_or_else(PoisonError::into_inner);
            let session = map
                .get(session_id)
                .ok_or_else(|| "Unknown P2P sessionId".to_string())?;
            if session.owner_device_id != owner_device_id {
                return Err("P2P session belongs to another device".into());
            }
            Arc::clone(&session.pc)
        };

        let init = RTCIceCandidateInit {
            candidate: candidate.to_string(),
            sdp_mid: params["sdpMid"].as_str().map(str::to_string),
            sdp_mline_index: params["sdpMLineIndex"]
                .as_u64()
                .and_then(|v| u16::try_from(v).ok()),
            username_fragment: None,
            url: None,
        };
        pc.add_ice_candidate(init)
            .await
            .map_err(|e| format!("Failed to add ICE candidate: {e}"))?;
        Ok(json!({ "ok": true }))
    }
}

#[cfg(test)]
mod tests {
    use super::framing::*;

    #[test]
    fn verifies_dtls_fingerprint_in_sdp() {
        let fp = "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99";
        let sdp = format!("v=0\r\na=fingerprint:sha-256 {fp}\r\n");
        let extracted = extract_dtls_fingerprint_from_sdp(&sdp).expect("fingerprint");
        assert!(verify_dtls_fingerprint(fp, &extracted));
        let tampered = fp.replacen("AA", "AB", 1);
        assert!(!verify_dtls_fingerprint(&tampered, &extracted));
    }

    #[test]
    fn fragments_and_reassembles_out_of_order_with_duplicate() {
        let payload = "x".repeat(40_000);
        let frames = fragment_message(9, &payload, WEBRTC_DC_MAX_MESSAGE_BYTES).expect("frames");
        assert!(frames.len() >= 3);
        for f in &frames {
            assert!(f.len() <= WEBRTC_DC_MAX_MESSAGE_BYTES);
        }

        let mut reassembler = FrameReassembler::default();
        let mut out = None;
        for f in frames.iter().rev() {
            if let Some(msg) = reassembler.push(f).expect("push") {
                out = Some(msg);
            }
        }
        assert_eq!(out.as_deref(), Some(payload.as_str()));

        // Duplicate first frame is ignored idempotently.
        assert!(reassembler.push(&frames[0]).expect("dup1").is_none());
        assert!(reassembler.push(&frames[0]).expect("dup2").is_none());
    }

    #[test]
    fn rejects_malformed_short_frame() {
        let mut reassembler = FrameReassembler::default();
        assert!(reassembler.push(&[1, 2, 3]).is_err());
    }

    #[test]
    fn formats_and_roundtrips_rpc_response_frames() {
        let ok_text = super::format_rpc_response(
            serde_json::json!("req-1"),
            Ok(serde_json::json!({ "pong": true })),
        );
        let frames = fragment_message(1, &ok_text, WEBRTC_DC_MAX_MESSAGE_BYTES).expect("frames");
        let mut reassembler = FrameReassembler::default();
        let mut decoded = None;
        for f in frames {
            if let Some(msg) = reassembler.push(&f).expect("push") {
                decoded = Some(msg);
            }
        }
        let parsed: serde_json::Value =
            serde_json::from_str(&decoded.expect("decoded")).expect("json");
        assert_eq!(parsed["id"], "req-1");
        assert_eq!(parsed["ok"], true);
        assert_eq!(parsed["result"]["pong"], true);

        let err_text =
            super::format_rpc_response(serde_json::json!("req-2"), Err("boom".to_string()));
        let err_val: serde_json::Value = serde_json::from_str(&err_text).expect("json");
        assert_eq!(err_val["id"], "req-2");
        assert_eq!(err_val["ok"], false);
        assert_eq!(err_val["error"], "boom");
    }
}
