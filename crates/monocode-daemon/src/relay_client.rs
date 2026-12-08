//! Daemon-side E2EE relay connector: bridges encrypted companion WebSocket envelopes
//! to the local `DaemonState` JSON-RPC dispatcher and event broadcast stream.
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine as _;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio::sync::{broadcast, watch};
use tokio_tungstenite::tungstenite::Message;
use uuid::Uuid;

use crate::relay_e2ee::{
    decrypt_envelope, derive_session_key_from_secret, encrypt_envelope, generate_pairing_secret,
};
use crate::relay_server::{RelayRole, RelayWireMessage};
use crate::{dispatch_rpc_text, DaemonState};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayConnectResult {
    pub room_id: String,
    pub relay_url: String,
    pub pairing_secret_base64: String,
    pub pairing_uri: String,
    pub device_id: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayRoomStatus {
    pub room_id: String,
    pub relay_url: String,
    pub device_id: String,
    pub connected: bool,
    pub peer_count: usize,
}

struct ActiveRelayRoom {
    room_id: String,
    relay_url: String,
    device_id: String,
    connected: Arc<AtomicBool>,
    peer_count: Arc<AtomicU64>,
    shutdown_tx: watch::Sender<bool>,
}

pub struct DaemonRelayHost {
    rooms: Mutex<HashMap<String, ActiveRelayRoom>>,
}

impl Default for DaemonRelayHost {
    fn default() -> Self {
        Self {
            rooms: Mutex::new(HashMap::new()),
        }
    }
}

impl DaemonRelayHost {
    pub fn list(&self) -> Vec<RelayRoomStatus> {
        let guard = self.rooms.lock().unwrap_or_else(PoisonError::into_inner);
        guard
            .values()
            .map(|r| RelayRoomStatus {
                room_id: r.room_id.clone(),
                relay_url: r.relay_url.clone(),
                device_id: r.device_id.clone(),
                connected: r.connected.load(Ordering::Relaxed),
                peer_count: r.peer_count.load(Ordering::Relaxed) as usize,
            })
            .collect()
    }

    pub fn disconnect(&self, room_id: &str) -> bool {
        let removed = self
            .rooms
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(room_id);
        if let Some(room) = removed {
            let _ = room.shutdown_tx.send(true);
            true
        } else {
            false
        }
    }

    pub fn disconnect_all(&self) {
        let drained: Vec<ActiveRelayRoom> = self
            .rooms
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .drain()
            .map(|(_, room)| room)
            .collect();
        for room in drained {
            let _ = room.shutdown_tx.send(true);
        }
    }

    pub fn connect(
        &self,
        state: Arc<DaemonState>,
        relay_url: String,
        room_id: Option<String>,
        pairing_secret_base64: Option<String>,
    ) -> Result<RelayConnectResult, String> {
        let relay_url = relay_url.trim().to_string();
        if !relay_url.starts_with("ws://") && !relay_url.starts_with("wss://") {
            return Err("Relay URL must start with ws:// or wss://".to_string());
        }

        let room_id = room_id
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| format!("mc-{}", Uuid::new_v4()));

        let secret_bytes = match pairing_secret_base64 {
            Some(b64) if !b64.trim().is_empty() => BASE64
                .decode(b64.trim().as_bytes())
                .map_err(|e| format!("Invalid pairingSecretBase64: {e}"))?,
            _ => generate_pairing_secret()?.to_vec(),
        };
        let session_key = derive_session_key_from_secret(&secret_bytes, &room_id)?;
        let secret_b64 = BASE64.encode(&secret_bytes);
        let device_id = format!("daemon-{}", Uuid::new_v4());

        // Replace any existing relay task for the same room_id.
        self.disconnect(&room_id);

        let (shutdown_tx, mut shutdown_rx) = watch::channel(false);
        let connected = Arc::new(AtomicBool::new(false));
        let peer_count = Arc::new(AtomicU64::new(0));

        let connected_flag = Arc::clone(&connected);
        let peer_counter = Arc::clone(&peer_count);
        let task_relay_url = relay_url.clone();
        let task_room_id = room_id.clone();
        let task_device_id = device_id.clone();

        tokio::spawn(async move {
            let Ok((ws, _)) = tokio_tungstenite::connect_async(&task_relay_url).await else {
                return;
            };
            let (mut sink, mut source) = ws.split();
            let register = RelayWireMessage::Register {
                room_id: task_room_id.clone(),
                role: RelayRole::Host,
                device_id: task_device_id.clone(),
            };
            let Ok(reg_text) = serde_json::to_string(&register) else {
                return;
            };
            if sink.send(Message::Text(reg_text.into())).await.is_err() {
                return;
            }
            connected_flag.store(true, Ordering::Relaxed);

            let mut events_rx = state.events.subscribe();
            let mut seq: u64 = 1;

            loop {
                tokio::select! {
                    biased;
                    _ = shutdown_rx.changed() => {
                        if *shutdown_rx.borrow() {
                            break;
                        }
                    }
                    incoming = source.next() => {
                        let Some(Ok(msg)) = incoming else { break };
                        match msg {
                            Message::Text(text) => {
                                let Ok(wire) = serde_json::from_str::<RelayWireMessage>(&text) else {
                                    continue;
                                };
                                match wire {
                                    RelayWireMessage::Registered { peer_count: count, .. } => {
                                        peer_counter.store(count as u64, Ordering::Relaxed);
                                    }
                                    RelayWireMessage::PeerJoined { .. } => {
                                        peer_counter.fetch_add(1, Ordering::Relaxed);
                                    }
                                    RelayWireMessage::PeerLeft { .. } => {
                                        let _ = peer_counter.try_update(
                                            Ordering::Relaxed,
                                            Ordering::Relaxed,
                                            |v| Some(v.saturating_sub(1)),
                                        );
                                    }
                                    RelayWireMessage::Envelope { envelope } => {
                                        let Ok(plain_bytes) = decrypt_envelope(&session_key, &envelope) else {
                                            continue;
                                        };
                                        let Ok(plain_text) = String::from_utf8(plain_bytes) else {
                                            continue;
                                        };
                                        let response = dispatch_rpc_text(&state, &plain_text);
                                        let Ok(resp_json) = serde_json::to_vec(&response) else {
                                            continue;
                                        };
                                        let Ok(resp_env) = encrypt_envelope(
                                            &session_key,
                                            &task_room_id,
                                            &task_device_id,
                                            seq,
                                            &resp_json,
                                        ) else {
                                            continue;
                                        };
                                        seq = seq.wrapping_add(1);
                                        let Ok(out_text) = serde_json::to_string(&RelayWireMessage::Envelope {
                                            envelope: resp_env,
                                        }) else {
                                            continue;
                                        };
                                        if sink.send(Message::Text(out_text.into())).await.is_err() {
                                            break;
                                        }
                                    }
                                    _ => {}
                                }
                            }
                            Message::Close(_) => break,
                            _ => {}
                        }
                    }
                    notif = events_rx.recv() => {
                        match notif {
                            Ok(event) => {
                                let Ok(notif_bytes) = serde_json::to_vec(&json!({
                                    "jsonrpc": "2.0",
                                    "method": event.method,
                                    "params": event.params,
                                })) else {
                                    continue;
                                };
                                let Ok(env) = encrypt_envelope(
                                    &session_key,
                                    &task_room_id,
                                    &task_device_id,
                                    seq,
                                    &notif_bytes,
                                ) else {
                                    continue;
                                };
                                seq = seq.wrapping_add(1);
                                let Ok(out_text) = serde_json::to_string(&RelayWireMessage::Envelope {
                                    envelope: env,
                                }) else {
                                    continue;
                                };
                                if sink.send(Message::Text(out_text.into())).await.is_err() {
                                    break;
                                }
                            }
                            Err(broadcast::error::RecvError::Lagged(_)) => continue,
                            Err(broadcast::error::RecvError::Closed) => break,
                        }
                    }
                }
            }
            connected_flag.store(false, Ordering::Relaxed);
            let _ = sink.close().await;
        });

        self.rooms
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(
                room_id.clone(),
                ActiveRelayRoom {
                    room_id: room_id.clone(),
                    relay_url: relay_url.clone(),
                    device_id: device_id.clone(),
                    connected,
                    peer_count,
                    shutdown_tx,
                },
            );

        let pairing_uri = format!(
            "pulsecode://relay?url={}&room={}&secret={}",
            url_encode_component(&relay_url),
            url_encode_component(&room_id),
            url_encode_component(&secret_b64),
        );

        Ok(RelayConnectResult {
            room_id,
            relay_url,
            pairing_secret_base64: secret_b64,
            pairing_uri,
            device_id,
        })
    }
}

impl Drop for DaemonRelayHost {
    fn drop(&mut self) {
        self.disconnect_all();
    }
}

fn url_encode_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            _ => {
                out.push('%');
                out.push_str(&format!("{byte:02X}"));
            }
        }
    }
    out
}
