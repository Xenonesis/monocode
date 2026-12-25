use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::hook_protocol::{
    constant_time_eq, default_state_file_path, generate_bearer_token, now_millis,
    project_name_from_cwd, truncate_preview, write_owner_only_file, HookDecisionResponse,
    HookEventKind, HookEventPayload, HookQuestionField, HookRequestEnvelope, HookServerStateFile,
    HOOK_DEFAULT_BLOCK_TIMEOUT_SECS, HOOK_MAX_BLOCK_TIMEOUT_SECS, HOOK_MAX_REQUEST_BYTES,
    HOOK_TOOL_PREVIEW_MAX_CHARS,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HookServerStatus {
    pub running: bool,
    pub transport: String,
    pub endpoint: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub port: Option<u16>,
    pub state_file: String,
    pub active_external_sessions: usize,
    pub pending_requests: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ExternalSessionRecord {
    pub external_session_id: String,
    pub cli: String,
    pub cwd: String,
    pub title: String,
    pub phase: String,
    pub active_tool_label: Option<String>,
    pub updated_at: u64,
    pub terminal_pid: Option<u32>,
    pub supports_blocking_approvals: bool,
}

#[derive(Debug, Clone)]
pub struct ExternalAttentionRecord {
    pub id: String,
    pub external_session_id: String,
    pub hook_request_id: String,
    pub cli: String,
    pub cwd: String,
    pub priority: String,
    pub title: String,
    pub subtitle: String,
    pub project_label: String,
    pub tool_preview: Option<String>,
    pub questions: Option<Vec<HookQuestionField>>,
    pub timestamp: u64,
}

#[derive(Debug, Clone)]
pub struct HookDecisionInput {
    pub decision: String,
    pub reason: Option<String>,
}

pub type HookStateChangedCallback = Arc<dyn Fn(bool, bool) + Send + Sync>;

struct InnerStore {
    sessions: HashMap<String, ExternalSessionRecord>,
    attentions: HashMap<String, ExternalAttentionRecord>,
    pending: HashMap<String, mpsc::Sender<HookDecisionInput>>,
}

impl Default for InnerStore {
    fn default() -> Self {
        Self {
            sessions: HashMap::new(),
            attentions: HashMap::new(),
            pending: HashMap::new(),
        }
    }
}

pub struct HookServer {
    token: String,
    transport: String,
    endpoint: String,
    port: Option<u16>,
    state_file: PathBuf,
    #[cfg(unix)]
    socket_path: Option<PathBuf>,
    shutdown: Arc<AtomicBool>,
    store: Arc<Mutex<InnerStore>>,
    on_change: HookStateChangedCallback,
    last_error: Mutex<Option<String>>,
}

impl HookServer {
    pub fn start_default(on_change: HookStateChangedCallback) -> Result<Arc<Self>, String> {
        let state_file = default_state_file_path()?;
        #[cfg(windows)]
        {
            Self::start_tcp(state_file, on_change)
        }
        #[cfg(unix)]
        {
            let socket_path = super::hook_protocol::default_socket_path()?;
            Self::start_unix(state_file, socket_path, on_change)
        }
    }

    pub fn start_tcp(
        state_file: PathBuf,
        on_change: HookStateChangedCallback,
    ) -> Result<Arc<Self>, String> {
        let listener = std::net::TcpListener::bind("127.0.0.1:0")
            .map_err(|err| format!("Could not bind hook server loopback port: {err}"))?;
        let local_addr = listener
            .local_addr()
            .map_err(|err| format!("Could not read hook server address: {err}"))?;
        listener
            .set_nonblocking(true)
            .map_err(|err| format!("Could not configure hook server socket: {err}"))?;

        let token = generate_bearer_token();
        let endpoint = format!("127.0.0.1:{}", local_addr.port());
        let state_payload = HookServerStateFile {
            transport: "tcp".to_string(),
            endpoint: endpoint.clone(),
            port: Some(local_addr.port()),
            token: token.clone(),
            pid: std::process::id(),
            updated_at: now_millis(),
        };
        let encoded = serde_json::to_vec_pretty(&state_payload)
            .map_err(|err| format!("Could not serialize hook state: {err}"))?;
        write_owner_only_file(&state_file, &encoded)?;

        let server = Arc::new(Self {
            token,
            transport: "tcp".to_string(),
            endpoint,
            port: Some(local_addr.port()),
            state_file,
            #[cfg(unix)]
            socket_path: None,
            shutdown: Arc::new(AtomicBool::new(false)),
            store: Arc::new(Mutex::new(InnerStore::default())),
            on_change,
            last_error: Mutex::new(None),
        });

        let accept_server = Arc::clone(&server);
        thread::Builder::new()
            .name("pulsecode-island-hook-tcp".to_string())
            .spawn(move || accept_server.run_tcp_loop(listener))
            .map_err(|err| format!("Could not spawn hook server thread: {err}"))?;

        Ok(server)
    }

    #[cfg(unix)]
    pub fn start_unix(
        state_file: PathBuf,
        socket_path: PathBuf,
        on_change: HookStateChangedCallback,
    ) -> Result<Arc<Self>, String> {
        use std::os::unix::fs::PermissionsExt;
        use std::os::unix::net::UnixListener;

        if let Some(parent) = socket_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|err| format!("Could not create socket directory: {err}"))?;
            let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
        }
        if socket_path.exists() {
            let _ = fs::remove_file(&socket_path);
        }
        let listener = UnixListener::bind(&socket_path)
            .map_err(|err| format!("Could not bind hook Unix socket: {err}"))?;
        let _ = fs::set_permissions(&socket_path, fs::Permissions::from_mode(0o600));
        listener
            .set_nonblocking(true)
            .map_err(|err| format!("Could not configure hook Unix socket: {err}"))?;

        let token = generate_bearer_token();
        let endpoint = socket_path.to_string_lossy().to_string();
        let state_payload = HookServerStateFile {
            transport: "uds".to_string(),
            endpoint: endpoint.clone(),
            port: None,
            token: token.clone(),
            pid: std::process::id(),
            updated_at: now_millis(),
        };
        let encoded = serde_json::to_vec_pretty(&state_payload)
            .map_err(|err| format!("Could not serialize hook state: {err}"))?;
        write_owner_only_file(&state_file, &encoded)?;

        let server = Arc::new(Self {
            token,
            transport: "uds".to_string(),
            endpoint,
            port: None,
            state_file,
            socket_path: Some(socket_path),
            shutdown: Arc::new(AtomicBool::new(false)),
            store: Arc::new(Mutex::new(InnerStore::default())),
            on_change,
            last_error: Mutex::new(None),
        });

        let accept_server = Arc::clone(&server);
        thread::Builder::new()
            .name("pulsecode-island-hook-uds".to_string())
            .spawn(move || accept_server.run_unix_loop(listener))
            .map_err(|err| format!("Could not spawn hook server thread: {err}"))?;

        Ok(server)
    }

    pub fn shutdown(&self) {
        self.shutdown.store(true, Ordering::SeqCst);
        if let Ok(mut store) = self.store.lock() {
            store.pending.clear();
            store.attentions.clear();
        }
        // Only remove state file if it still belongs to this process.
        if let Ok(raw) = fs::read_to_string(&self.state_file) {
            if let Ok(parsed) = serde_json::from_str::<HookServerStateFile>(&raw) {
                if parsed.pid == std::process::id() {
                    let _ = fs::remove_file(&self.state_file);
                }
            }
        }
        #[cfg(unix)]
        if let Some(ref sock) = self.socket_path {
            let _ = fs::remove_file(sock);
        }
    }

    pub fn status(&self) -> HookServerStatus {
        let (sessions, pending) = self
            .store
            .lock()
            .map(|s| (s.sessions.len(), s.pending.len()))
            .unwrap_or((0, 0));
        HookServerStatus {
            running: !self.shutdown.load(Ordering::SeqCst),
            transport: self.transport.clone(),
            endpoint: self.endpoint.clone(),
            port: self.port,
            state_file: self.state_file.to_string_lossy().to_string(),
            active_external_sessions: sessions,
            pending_requests: pending,
            error: self.last_error.lock().ok().and_then(|e| e.clone()),
        }
    }

    pub fn snapshot_records(&self) -> (Vec<ExternalSessionRecord>, Vec<ExternalAttentionRecord>) {
        let Ok(store) = self.store.lock() else {
            return (Vec::new(), Vec::new());
        };
        (
            store.sessions.values().cloned().collect(),
            store.attentions.values().cloned().collect(),
        )
    }

    pub fn respond_approval(
        &self,
        external_session_id: &str,
        hook_request_id: &str,
        decision: &str,
        reason: Option<String>,
    ) -> Result<(), String> {
        let normalized = match decision {
            "allow" | "deny" => decision.to_string(),
            _ => return Err("Decision must be allow or deny.".to_string()),
        };
        let sender = {
            let mut store = self.store.lock().map_err(|_| "hook store lock poisoned")?;
            let tx = store.pending.remove(hook_request_id);
            if tx.is_some() {
                store.attentions.remove(hook_request_id);
                if let Some(session) = store.sessions.get_mut(external_session_id) {
                    session.phase = "running".to_string();
                    session.updated_at = now_millis();
                }
            }
            tx
        };
        let Some(tx) = sender else {
            return Err("Already answered or timed out in terminal.".to_string());
        };
        tx.send(HookDecisionInput {
            decision: normalized,
            reason: reason.filter(|r| !r.trim().is_empty()),
        })
        .map_err(|_| "Hook connection closed before decision was sent.".to_string())?;
        (self.on_change)(false, false);
        Ok(())
    }

    pub fn dismiss_attention(&self, id: &str) -> bool {
        let removed = self
            .store
            .lock()
            .ok()
            .map(|mut store| {
                let target_req = store
                    .attentions
                    .iter()
                    .find(|(_, rec)| rec.id == id)
                    .map(|(k, _)| k.clone());
                if let Some(req_id) = target_req {
                    store.attentions.remove(&req_id);
                    store.pending.remove(&req_id);
                    true
                } else {
                    false
                }
            })
            .unwrap_or(false);
        if removed {
            (self.on_change)(false, false);
        }
        removed
    }

    fn run_tcp_loop(self: Arc<Self>, listener: std::net::TcpListener) {
        while !self.shutdown.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((stream, addr)) => {
                    if !addr.ip().is_loopback() {
                        continue;
                    }
                    let srv = Arc::clone(&self);
                    thread::spawn(move || {
                        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                        let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
                        srv.handle_stream(stream);
                    });
                }
                Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(25));
                }
                Err(err) => {
                    if let Ok(mut last) = self.last_error.lock() {
                        *last = Some(err.to_string());
                    }
                    thread::sleep(Duration::from_millis(100));
                }
            }
        }
    }

    #[cfg(unix)]
    fn run_unix_loop(self: Arc<Self>, listener: std::os::unix::net::UnixListener) {
        while !self.shutdown.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((stream, _)) => {
                    let srv = Arc::clone(&self);
                    thread::spawn(move || {
                        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                        let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
                        srv.handle_stream(stream);
                    });
                }
                Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(25));
                }
                Err(err) => {
                    if let Ok(mut last) = self.last_error.lock() {
                        *last = Some(err.to_string());
                    }
                    thread::sleep(Duration::from_millis(100));
                }
            }
        }
    }

    fn handle_stream<S: Read + Write>(&self, mut stream: S) {
        let mut reader = BufReader::new(
            std::io::Read::by_ref(&mut stream).take((HOOK_MAX_REQUEST_BYTES + 1) as u64),
        );
        let mut line = Vec::new();
        match reader.read_until(b'\n', &mut line) {
            Ok(0) => return,
            Ok(_) if line.len() > HOOK_MAX_REQUEST_BYTES => {
                let _ = write_json_line(
                    &mut stream,
                    &HookDecisionResponse::error("Hook payload exceeds 256 KiB limit."),
                );
                return;
            }
            Ok(_) => {}
            Err(_) => return,
        }

        let req: HookRequestEnvelope = match serde_json::from_slice(&line) {
            Ok(parsed) => parsed,
            Err(_) => {
                let _ = write_json_line(
                    &mut stream,
                    &HookDecisionResponse::error("Malformed hook request."),
                );
                return;
            }
        };

        if !constant_time_eq(req.token.trim().as_bytes(), self.token.as_bytes()) {
            let _ = write_json_line(&mut stream, &HookDecisionResponse::error("Unauthorized."));
            return;
        }

        let timeout_secs = req
            .timeout_secs
            .unwrap_or(HOOK_DEFAULT_BLOCK_TIMEOUT_SECS)
            .clamp(1, HOOK_MAX_BLOCK_TIMEOUT_SECS);
        let response = self.process_event(req.event, Duration::from_secs(timeout_secs));
        let _ = write_json_line(&mut stream, &response);
    }

    fn process_event(&self, event: HookEventPayload, timeout: Duration) -> HookDecisionResponse {
        let ts = event.timestamp.unwrap_or_else(now_millis);
        let session_id = event.external_session_id.trim().to_string();
        let cli = event.cli.trim().to_ascii_lowercase();
        if session_id.is_empty() || cli.is_empty() {
            return HookDecisionResponse::error("Missing cli or externalSessionId.");
        }
        let project = project_name_from_cwd(&event.cwd);
        let default_title = event
            .title
            .clone()
            .filter(|t| !t.trim().is_empty())
            .unwrap_or_else(|| {
                format!(
                    "{} · {}",
                    super::hook_protocol::cli_display_name(&cli),
                    project
                )
            });
        let preview = event
            .tool_preview
            .as_deref()
            .map(|s| truncate_preview(s, HOOK_TOOL_PREVIEW_MAX_CHARS));
        let tool_label = event
            .tool_name
            .as_deref()
            .map(|t| truncate_preview(t, 80))
            .filter(|t| !t.is_empty());

        match event.event {
            HookEventKind::SessionStart | HookEventKind::ToolStart | HookEventKind::ToolEnd => {
                if let Ok(mut store) = self.store.lock() {
                    let entry = store.sessions.entry(session_id.clone()).or_insert_with(|| {
                        ExternalSessionRecord {
                            external_session_id: session_id.clone(),
                            cli: cli.clone(),
                            cwd: event.cwd.clone(),
                            title: default_title.clone(),
                            phase: "running".to_string(),
                            active_tool_label: None,
                            updated_at: ts,
                            terminal_pid: event.pid,
                            supports_blocking_approvals: cli == "claude",
                        }
                    });
                    if !event.cwd.is_empty() {
                        entry.cwd = event.cwd.clone();
                    }
                    if event.title.is_some() {
                        entry.title = default_title;
                    }
                    if event.pid.is_some() {
                        entry.terminal_pid = event.pid;
                    }
                    entry.phase = "running".to_string();
                    entry.active_tool_label = match event.event {
                        HookEventKind::ToolStart => tool_label,
                        HookEventKind::ToolEnd => None,
                        _ => entry.active_tool_label.clone(),
                    };
                    entry.updated_at = ts;
                }
                (self.on_change)(false, false);
                HookDecisionResponse::ok_ack()
            }
            HookEventKind::TurnComplete => {
                if let Ok(mut store) = self.store.lock() {
                    let entry = store.sessions.entry(session_id.clone()).or_insert_with(|| {
                        ExternalSessionRecord {
                            external_session_id: session_id.clone(),
                            cli: cli.clone(),
                            cwd: event.cwd.clone(),
                            title: default_title.clone(),
                            phase: "completed".to_string(),
                            active_tool_label: None,
                            updated_at: ts,
                            terminal_pid: event.pid,
                            supports_blocking_approvals: cli == "claude",
                        }
                    });
                    entry.phase = "completed".to_string();
                    entry.active_tool_label = None;
                    entry.updated_at = ts;
                }
                (self.on_change)(false, true);
                HookDecisionResponse::ok_ack()
            }
            HookEventKind::Error => {
                if let Ok(mut store) = self.store.lock() {
                    let entry = store.sessions.entry(session_id.clone()).or_insert_with(|| {
                        ExternalSessionRecord {
                            external_session_id: session_id.clone(),
                            cli: cli.clone(),
                            cwd: event.cwd.clone(),
                            title: default_title.clone(),
                            phase: "error".to_string(),
                            active_tool_label: None,
                            updated_at: ts,
                            terminal_pid: event.pid,
                            supports_blocking_approvals: cli == "claude",
                        }
                    });
                    entry.phase = "error".to_string();
                    entry.active_tool_label =
                        event.message.as_deref().map(|m| truncate_preview(m, 80));
                    entry.updated_at = ts;
                }
                (self.on_change)(true, false);
                HookDecisionResponse::ok_ack()
            }
            HookEventKind::SessionEnd => {
                if let Ok(mut store) = self.store.lock() {
                    store.sessions.remove(&session_id);
                    let req_ids: Vec<String> = store
                        .attentions
                        .iter()
                        .filter(|(_, rec)| rec.external_session_id == session_id)
                        .map(|(k, _)| k.clone())
                        .collect();
                    for req_id in req_ids {
                        store.attentions.remove(&req_id);
                        store.pending.remove(&req_id);
                    }
                }
                (self.on_change)(false, false);
                HookDecisionResponse::ok_ack()
            }
            HookEventKind::PermissionRequest | HookEventKind::QuestionRequest => {
                let req_id = event
                    .request_id
                    .filter(|r| !r.trim().is_empty())
                    .unwrap_or_else(|| format!("hook-{}", Uuid::new_v4().simple()));
                let is_question = matches!(event.event, HookEventKind::QuestionRequest);
                let phase = if is_question {
                    "waiting_question"
                } else {
                    "waiting_approval"
                };
                let priority = if is_question {
                    "awaiting_question"
                } else {
                    "awaiting_approval"
                };
                let subtitle = if let Some(ref tool) = tool_label {
                    format!("Approve {tool}")
                } else if let Some(ref msg) = event.message {
                    truncate_preview(msg, 120)
                } else if is_question {
                    "External CLI asked a question".to_string()
                } else {
                    "Permission requested".to_string()
                };

                let rx_opt = if event.blocking {
                    let (tx, rx) = mpsc::channel();
                    if let Ok(mut store) = self.store.lock() {
                        let entry = store.sessions.entry(session_id.clone()).or_insert_with(|| {
                            ExternalSessionRecord {
                                external_session_id: session_id.clone(),
                                cli: cli.clone(),
                                cwd: event.cwd.clone(),
                                title: default_title.clone(),
                                phase: phase.to_string(),
                                active_tool_label: tool_label.clone(),
                                updated_at: ts,
                                terminal_pid: event.pid,
                                supports_blocking_approvals: true,
                            }
                        });
                        entry.phase = phase.to_string();
                        entry.active_tool_label = tool_label.clone();
                        entry.updated_at = ts;
                        store.pending.insert(req_id.clone(), tx);
                        store.attentions.insert(
                            req_id.clone(),
                            ExternalAttentionRecord {
                                id: format!("ext:{req_id}"),
                                external_session_id: session_id.clone(),
                                hook_request_id: req_id.clone(),
                                cli: cli.clone(),
                                cwd: event.cwd.clone(),
                                priority: priority.to_string(),
                                title: default_title,
                                subtitle,
                                project_label: project,
                                tool_preview: preview,
                                questions: event.questions,
                                timestamp: ts,
                            },
                        );
                    }
                    Some(rx)
                } else {
                    if let Ok(mut store) = self.store.lock() {
                        let entry = store.sessions.entry(session_id.clone()).or_insert_with(|| {
                            ExternalSessionRecord {
                                external_session_id: session_id.clone(),
                                cli: cli.clone(),
                                cwd: event.cwd.clone(),
                                title: default_title,
                                phase: phase.to_string(),
                                active_tool_label: tool_label,
                                updated_at: ts,
                                terminal_pid: event.pid,
                                supports_blocking_approvals: false,
                            }
                        });
                        entry.phase = phase.to_string();
                        entry.updated_at = ts;
                    }
                    None
                };

                (self.on_change)(true, false);

                if let Some(rx) = rx_opt {
                    match rx.recv_timeout(timeout) {
                        Ok(reply) => HookDecisionResponse {
                            ok: true,
                            decision: Some(reply.decision),
                            reason: reply.reason,
                            skip: None,
                            fallback: None,
                            error: None,
                        },
                        Err(_) => {
                            if let Ok(mut store) = self.store.lock() {
                                store.pending.remove(&req_id);
                                store.attentions.remove(&req_id);
                                if let Some(entry) = store.sessions.get_mut(&session_id) {
                                    if entry.phase == phase {
                                        entry.phase = "running".to_string();
                                        entry.updated_at = now_millis();
                                    }
                                }
                            }
                            (self.on_change)(false, false);
                            HookDecisionResponse::fallback()
                        }
                    }
                } else {
                    HookDecisionResponse::ok_ack()
                }
            }
        }
    }
}

impl Drop for HookServer {
    fn drop(&mut self) {
        self.shutdown();
    }
}

fn write_json_line<W: Write>(writer: &mut W, value: &HookDecisionResponse) -> std::io::Result<()> {
    let encoded = serde_json::to_string(value).unwrap_or_else(|_| r#"{"ok":false}"#.to_string());
    writer.write_all(encoded.as_bytes())?;
    writer.write_all(b"\n")?;
    writer.flush()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpStream;

    fn send_tcp(addr: &str, raw_line: &str) -> HookDecisionResponse {
        let mut stream = TcpStream::connect(addr).unwrap();
        stream.write_all(raw_line.as_bytes()).unwrap();
        stream.write_all(b"\n").unwrap();
        stream.flush().unwrap();
        let mut reader = BufReader::new(stream);
        let mut out = String::new();
        reader.read_line(&mut out).unwrap();
        serde_json::from_str(&out).unwrap()
    }

    #[test]
    fn rejects_invalid_bearer_token_and_oversize_payload() {
        let dir = tempfile::tempdir().unwrap();
        let state_file = dir.path().join("island-hook.json");
        let server = HookServer::start_tcp(state_file.clone(), Arc::new(|_, _| {})).unwrap();
        let state: HookServerStateFile =
            serde_json::from_str(&fs::read_to_string(&state_file).unwrap()).unwrap();

        let bad_token = serde_json::json!({
            "token": "wrong",
            "event": {
                "event": "session_start",
                "cli": "claude",
                "externalSessionId": "s1"
            }
        })
        .to_string();
        let res = send_tcp(&state.endpoint, &bad_token);
        assert!(!res.ok);
        assert_eq!(res.error.as_deref(), Some("Unauthorized."));

        let huge = "a".repeat(HOOK_MAX_REQUEST_BYTES + 128);
        let res = send_tcp(&state.endpoint, &huge);
        assert!(!res.ok);
        assert!(res.error.unwrap().contains("256 KiB"));

        server.shutdown();
        assert!(!state_file.exists());
    }

    #[test]
    fn blocking_permission_roundtrip_allow_and_timeout_fallback() {
        let dir = tempfile::tempdir().unwrap();
        let state_file = dir.path().join("island-hook.json");
        let server = HookServer::start_tcp(state_file.clone(), Arc::new(|_, _| {})).unwrap();
        let state: HookServerStateFile =
            serde_json::from_str(&fs::read_to_string(&state_file).unwrap()).unwrap();

        let endpoint = state.endpoint.clone();
        let token = state.token.clone();
        let worker = thread::spawn(move || {
            let req = serde_json::json!({
                "token": token,
                "timeoutSecs": 5,
                "event": {
                    "event": "permission_request",
                    "cli": "claude",
                    "externalSessionId": "ext-1",
                    "cwd": "/repo/demo",
                    "toolName": "Bash",
                    "toolPreview": "npm test",
                    "requestId": "req-1",
                    "blocking": true
                }
            })
            .to_string();
            send_tcp(&endpoint, &req)
        });

        thread::sleep(Duration::from_millis(80));
        let (sessions, attentions) = server.snapshot_records();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].phase, "waiting_approval");
        assert_eq!(attentions.len(), 1);
        assert_eq!(attentions[0].hook_request_id, "req-1");

        server
            .respond_approval("ext-1", "req-1", "deny", Some("Use vitest".into()))
            .unwrap();
        let reply = worker.join().unwrap();
        assert!(reply.ok);
        assert_eq!(reply.decision.as_deref(), Some("deny"));
        assert_eq!(reply.reason.as_deref(), Some("Use vitest"));

        // Timeout fallback returns fallback=true so the CLI never hangs.
        let timeout_req = serde_json::json!({
            "token": state.token,
            "timeoutSecs": 1,
            "event": {
                "event": "permission_request",
                "cli": "claude",
                "externalSessionId": "ext-2",
                "cwd": "/repo/demo",
                "requestId": "req-timeout",
                "blocking": true
            }
        })
        .to_string();
        let timeout_reply = send_tcp(&state.endpoint, &timeout_req);
        assert!(timeout_reply.ok);
        assert_eq!(timeout_reply.fallback, Some(true));
        let (_, attentions_after) = server.snapshot_records();
        assert!(attentions_after.is_empty());

        server.shutdown();
    }
}
