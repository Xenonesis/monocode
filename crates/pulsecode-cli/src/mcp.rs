//! Minimal MCP stdio server over the same daemon RPC as the CLI.
//!
//! Protocol: one JSON-RPC object per line on stdin/stdout. Nothing else is
//! written to stdout; diagnostics go to stderr.
use std::io::{self, BufRead, Write};

use serde_json::{json, Value};

pub const PROTOCOL_VERSION: &str = "2024-11-05";

pub const TOOL_NAMES: [&str; 15] = [
    "pulsecode_status",
    "pulsecode_models_list",
    "pulsecode_sessions_list",
    "pulsecode_sessions_read",
    "pulsecode_sessions_start",
    "pulsecode_sessions_send",
    "pulsecode_sessions_wait",
    "pulsecode_sessions_stop",
    "pulsecode_sessions_archive",
    "pulsecode_sessions_handoff",
    "pulsecode_worktrees_list",
    "pulsecode_worktrees_create",
    "pulsecode_approvals_list",
    "pulsecode_approvals_respond",
    "pulsecode_preview_open",
];

fn object(properties: Value, required: &[&str]) -> Value {
    json!({
        "type": "object",
        "properties": properties,
        "required": required,
        "additionalProperties": false,
    })
}

fn new_session_id() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    format!("mcp-session-{}-{nanos}", std::process::id())
}

fn tools() -> Vec<Value> {
    vec![
        json!({
            "name": "pulsecode_status",
            "description": "Report whether the live PulseCode daemon is healthy.",
            "inputSchema": object(json!({}), &[]),
        }),
        json!({
            "name": "pulsecode_models_list",
            "description": "List available harness providers, models, and permission modes.",
            "inputSchema": object(json!({}), &[]),
        }),
        json!({
            "name": "pulsecode_sessions_list",
            "description": "List project sessions with IDs, titles and busy state.",
            "inputSchema": object(json!({}), &[]),
        }),
        json!({
            "name": "pulsecode_sessions_read",
            "description": "Read a session conversation transcript.",
            "inputSchema": object(json!({
                "sessionId": { "type": "string", "description": "Session ID" }
            }), &["sessionId"]),
        }),
        json!({
            "name": "pulsecode_sessions_start",
            "description": "Start a new harness session in a project or worktree.",
            "inputSchema": object(json!({
                "projectId": { "type": "string", "description": "Project ID or checkout path" },
                "prompt": { "type": "string", "description": "Initial prompt text" },
                "provider": { "type": "string", "description": "Optional harness provider (e.g. claude, codex, pi)" },
                "model": { "type": "string", "description": "Optional model ID" },
                "runtimeMode": { "type": "string", "description": "Optional permission mode override" },
                "worktreeCwd": { "type": "string", "description": "Optional existing worktree path" },
                "sessionId": { "type": "string", "description": "Optional explicit session ID" }
            }), &["projectId", "prompt"]),
        }),
        json!({
            "name": "pulsecode_sessions_send",
            "description": "Send a follow-up message to an idle session.",
            "inputSchema": object(json!({
                "sessionId": { "type": "string", "description": "Session ID" },
                "text": { "type": "string", "description": "Message text" }
            }), &["sessionId", "text"]),
        }),
        json!({
            "name": "pulsecode_sessions_wait",
            "description": "Wait until a session is idle, blocked on approval/question, or errors.",
            "inputSchema": object(json!({
                "sessionId": { "type": "string", "description": "Session ID" },
                "timeoutSecs": { "type": "number", "description": "Maximum wait time in seconds (default 120)" },
                "intervalMs": { "type": "number", "description": "Polling interval in milliseconds (default 1000)" }
            }), &["sessionId"]),
        }),
        json!({
            "name": "pulsecode_sessions_stop",
            "description": "Stop the active turn in a session.",
            "inputSchema": object(json!({
                "sessionId": { "type": "string", "description": "Session ID" }
            }), &["sessionId"]),
        }),
        json!({
            "name": "pulsecode_sessions_archive",
            "description": "Archive a session without deleting its worktree.",
            "inputSchema": object(json!({
                "sessionId": { "type": "string", "description": "Session ID" }
            }), &["sessionId"]),
        }),
        json!({
            "name": "pulsecode_sessions_handoff",
            "description": "Hand off recent context from an existing session to a new session on another harness.",
            "inputSchema": object(json!({
                "sessionId": { "type": "string", "description": "Source session ID" },
                "provider": { "type": "string", "description": "Target harness provider (e.g. claude, codex, pi)" },
                "model": { "type": "string", "description": "Optional target model ID" },
                "prompt": { "type": "string", "description": "Optional follow-up task note" },
                "projectId": { "type": "string", "description": "Optional target project ID override" },
                "worktreeCwd": { "type": "string", "description": "Optional existing worktree path" },
                "runtimeMode": { "type": "string", "description": "Optional permission mode override" }
            }), &["sessionId", "provider"]),
        }),
        json!({
            "name": "pulsecode_worktrees_list",
            "description": "List Git working copies for a project directory.",
            "inputSchema": object(json!({
                "cwd": { "type": "string", "description": "Project directory" }
            }), &["cwd"]),
        }),
        json!({
            "name": "pulsecode_worktrees_create",
            "description": "Create a named Git worktree from a base ref.",
            "inputSchema": object(json!({
                "cwd": { "type": "string", "description": "Project directory" },
                "branch": { "type": "string", "description": "New branch name" },
                "base": { "type": "string", "description": "Base ref, default HEAD" },
                "existing": { "type": "boolean", "description": "Use an existing branch" }
            }), &["cwd", "branch"]),
        }),
        json!({
            "name": "pulsecode_approvals_list",
            "description": "List Pulse tasks, including blocked approvals and questions.",
            "inputSchema": object(json!({}), &[]),
        }),
        json!({
            "name": "pulsecode_approvals_respond",
            "description": "Answer a blocked Pulse approval with allow or deny.",
            "inputSchema": object(json!({
                "taskId": { "type": "string", "description": "Pulse task ID" },
                "requestId": { "type": "string", "description": "Approval request ID" },
                "decision": { "type": "string", "enum": ["allow", "deny"] }
            }), &["taskId", "requestId", "decision"]),
        }),
        json!({
            "name": "pulsecode_preview_open",
            "description": "Open the embedded App Preview for a URL.",
            "inputSchema": object(json!({
                "url": { "type": "string", "description": "Preview URL" }
            }), &["url"]),
        }),
    ]
}

fn required_string(args: &Value, name: &str) -> Result<String, String> {
    args.get(name)
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| format!("Missing string argument '{name}'"))
}

fn tool_call(
    name: &str,
    args: &Value,
    call: &dyn Fn(&str, &Value) -> Result<Value, String>,
) -> Result<Value, String> {
    match name {
        "pulsecode_status" => call("system.health", &json!({})),
        "pulsecode_models_list" => call("models.list", &json!({})),
        "pulsecode_sessions_list" => call("sessions.list", &json!({})),
        "pulsecode_sessions_read" => {
            let session = required_string(args, "sessionId")?;
            call("conversation.read", &json!({ "conversationId": session }))
        }
        "pulsecode_sessions_start" => {
            let project_id = required_string(args, "projectId")?;
            let prompt = required_string(args, "prompt")?;
            if prompt.trim().is_empty() {
                return Err("prompt must not be empty".into());
            }
            let session_id = args
                .get("sessionId")
                .and_then(Value::as_str)
                .map(str::to_string)
                .unwrap_or_else(new_session_id);
            let mut params = json!({
                "sessionId": session_id,
                "projectId": project_id,
                "text": prompt,
            });
            if let Some(provider) = args.get("provider").and_then(Value::as_str) {
                params["harness"] = json!(provider);
            }
            if let Some(model) = args.get("model").and_then(Value::as_str) {
                params["model"] = json!(model);
            }
            if let Some(runtime_mode) = args.get("runtimeMode").and_then(Value::as_str) {
                params["runtimeMode"] = json!(runtime_mode);
            }
            if let Some(worktree_cwd) = args.get("worktreeCwd").and_then(Value::as_str) {
                params["worktreeCwd"] = json!(worktree_cwd);
            }
            call("session.start", &params)
        }
        "pulsecode_sessions_send" => {
            let session = required_string(args, "sessionId")?;
            let text = required_string(args, "text")?;
            call(
                "conversation.send",
                &json!({ "conversationId": session, "text": text }),
            )
        }
        "pulsecode_sessions_wait" => {
            let session = required_string(args, "sessionId")?;
            let timeout_secs = args
                .get("timeoutSecs")
                .and_then(Value::as_u64)
                .unwrap_or(120)
                .clamp(1, 600);
            let interval_ms = args
                .get("intervalMs")
                .and_then(Value::as_u64)
                .unwrap_or(1000)
                .clamp(100, 30_000);
            Ok(crate::commands::wait_with(
                &session,
                std::time::Duration::from_secs(timeout_secs),
                std::time::Duration::from_millis(interval_ms),
                call,
                &std::thread::sleep,
            ))
        }
        "pulsecode_sessions_stop" => {
            let session = required_string(args, "sessionId")?;
            call("session.cancel", &json!({ "conversationId": session }))
        }
        "pulsecode_sessions_archive" => {
            let session = required_string(args, "sessionId")?;
            call("session.archive", &json!({ "conversationId": session }))
        }
        "pulsecode_sessions_handoff" => {
            let source_session_id = required_string(args, "sessionId")?;
            let provider = required_string(args, "provider")?;
            let cmd = crate::args::HandoffCommand {
                source_session_id,
                provider,
                model: args.get("model").and_then(Value::as_str).map(String::from),
                extra_prompt: args.get("prompt").and_then(Value::as_str).map(String::from),
                project_id: args
                    .get("projectId")
                    .and_then(Value::as_str)
                    .map(String::from),
                worktree_cwd: args
                    .get("worktreeCwd")
                    .and_then(Value::as_str)
                    .map(String::from),
                runtime_mode: args
                    .get("runtimeMode")
                    .and_then(Value::as_str)
                    .map(String::from),
                session_id: new_session_id(),
                request_id: String::new(),
                timeout: crate::args::DEFAULT_TIMEOUT,
                data_dir: None,
            };
            Ok(crate::commands::handoff_with(&cmd, call))
        }
        "pulsecode_worktrees_list" => {
            let cwd = required_string(args, "cwd")?;
            call("worktrees.list", &json!({ "cwd": cwd }))
        }
        "pulsecode_worktrees_create" => {
            let cwd = required_string(args, "cwd")?;
            let branch = required_string(args, "branch")?;
            let mut params = json!({ "cwd": cwd, "branch": branch, "existing": false });
            if let Some(base) = args.get("base").and_then(Value::as_str) {
                params["base"] = json!(base);
            }
            if let Some(existing) = args.get("existing").and_then(Value::as_bool) {
                params["existing"] = json!(existing);
            }
            call("worktrees.create", &params)
        }
        "pulsecode_approvals_list" => call("pulses.list", &json!({})),
        "pulsecode_approvals_respond" => {
            let task = required_string(args, "taskId")?;
            let request = required_string(args, "requestId")?;
            let decision = required_string(args, "decision")?;
            if decision != "allow" && decision != "deny" {
                return Err("decision must be allow or deny".into());
            }
            call(
                "pulses.respond",
                &json!({ "pulseId": task, "requestId": request, "decision": decision }),
            )
        }
        "pulsecode_preview_open" => {
            let url = required_string(args, "url")?;
            call("preview.open", &json!({ "url": url }))
        }
        other => Err(format!("Unknown tool: {other}")),
    }
}

fn result_text(value: Value) -> Value {
    json!({
        "content": [{ "type": "text", "text": value.to_string() }],
        "isError": value.get("ok").and_then(Value::as_bool) == Some(false),
    })
}

/// Handles one JSON-RPC message. Returns `None` for notifications.
pub fn handle_message(
    message: &Value,
    call: &dyn Fn(&str, &Value) -> Result<Value, String>,
) -> Option<Value> {
    let id = message.get("id").cloned()?;
    let method = message.get("method").and_then(Value::as_str).unwrap_or("");
    let params = message.get("params").cloned().unwrap_or_else(|| json!({}));

    let result = match method {
        "initialize" => Ok(json!({
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "pulsecode", "version": env!("CARGO_PKG_VERSION") },
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools() })),
        "tools/call" => {
            let name = params.get("name").and_then(Value::as_str).unwrap_or("");
            let args = params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));
            match tool_call(name, &args, call) {
                Ok(value) => Ok(result_text(value)),
                Err(error) => Ok(result_text(json!({ "ok": false, "error": error }))),
            }
        }
        _ => Err((-32601, format!("Method not found: {method}"))),
    };
    Some(match result {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err((code, message)) => json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": code, "message": message },
        }),
    })
}

/// Runs the stdio loop until stdin closes.
pub fn serve() -> i32 {
    let stdin = io::stdin();
    let mut stdout = io::stdout().lock();
    let call = |method: &str, params: &Value| -> Result<Value, String> {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        pulsecode_daemon::ctl::call_blocking(
            method,
            params,
            &format!("mcp-{}-{nanos}", std::process::id()),
            std::time::Duration::from_secs(40),
        )
    };
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let message: Value = match serde_json::from_str(&line) {
            Ok(value) => value,
            Err(error) => {
                let response = json!({
                    "jsonrpc": "2.0",
                    "id": Value::Null,
                    "error": { "code": -32700, "message": format!("Parse error: {error}") }
                });
                let _ = writeln!(stdout, "{response}");
                let _ = stdout.flush();
                continue;
            }
        };
        if let Some(response) = handle_message(&message, &call) {
            let _ = writeln!(stdout, "{response}");
            let _ = stdout.flush();
        }
    }
    0
}
