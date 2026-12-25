//! Thin `PulseCode hook-bridge` subcommand invoked by external CLI hooks.
//! Reads hook JSON from stdin, posts it to the local authenticated Hook Server,
//! prints any structured decision back to stdout, and exits cleanly with 0 on
//! any unavailable/timeout condition so the host CLI never hangs.

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::time::Duration;

use serde_json::{json, Value};

use super::hook_protocol::{
    default_state_file_path, now_millis, truncate_preview, HookDecisionResponse, HookEventKind,
    HookEventPayload, HookRequestEnvelope, HookServerStateFile, HOOK_DEFAULT_BLOCK_TIMEOUT_SECS,
    HOOK_MAX_REQUEST_BYTES, HOOK_STATE_FILE_NAME, HOOK_TOOL_PREVIEW_MAX_CHARS,
};

pub fn run(args: Vec<String>) -> i32 {
    let mut cli = "claude".to_string();
    let mut event_override: Option<String> = None;
    let mut idx = 0;
    while idx < args.len() {
        match args[idx].as_str() {
            "--cli" if idx + 1 < args.len() => {
                cli = args[idx + 1].trim().to_ascii_lowercase();
                idx += 2;
            }
            "--event" if idx + 1 < args.len() => {
                event_override = Some(args[idx + 1].trim().to_string());
                idx += 2;
            }
            _ => idx += 1,
        }
    }

    let mut raw = Vec::new();
    let stdin = std::io::stdin();
    let _ = stdin
        .lock()
        .take((HOOK_MAX_REQUEST_BYTES + 1) as u64)
        .read_to_end(&mut raw);
    if raw.len() > HOOK_MAX_REQUEST_BYTES {
        return 0;
    }

    let parsed: Value = if raw.iter().all(|b| b.is_ascii_whitespace()) {
        json!({})
    } else {
        match serde_json::from_slice(&raw) {
            Ok(v) => v,
            Err(_) => return 0,
        }
    };

    let Some(event) = normalize_cli_payload(&cli, event_override.as_deref(), &parsed) else {
        return 0;
    };
    let Some(state) = load_state_file() else {
        return 0;
    };
    let envelope = HookRequestEnvelope {
        token: state.token.clone(),
        timeout_secs: if event.blocking {
            Some(HOOK_DEFAULT_BLOCK_TIMEOUT_SECS)
        } else {
            Some(5)
        },
        event: event.clone(),
    };

    let Some(response) = send_envelope(&state, &envelope, event.blocking) else {
        return 0;
    };
    if !response.ok || response.fallback == Some(true) {
        return 0;
    }

    if let Some(output) = format_cli_output(&cli, event.event, &response) {
        let _ = writeln!(std::io::stdout(), "{output}");
        let _ = std::io::stdout().flush();
    }
    0
}

fn load_state_file() -> Option<HookServerStateFile> {
    let mut candidates = Vec::new();
    if let Ok(primary) = default_state_file_path() {
        candidates.push(primary);
    }
    // WSL2 interop convenience: also inspect Windows user profile if mounted.
    if let Ok(win_user) = std::env::var("USERNAME") {
        let path = PathBuf::from("/mnt/c/Users")
            .join(win_user)
            .join(".pulsecode")
            .join(HOOK_STATE_FILE_NAME);
        candidates.push(path);
    }
    for path in candidates {
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(parsed) = serde_json::from_str::<HookServerStateFile>(&raw) {
                return Some(parsed);
            }
        }
    }
    None
}

fn send_envelope(
    state: &HookServerStateFile,
    envelope: &HookRequestEnvelope,
    blocking: bool,
) -> Option<HookDecisionResponse> {
    let read_timeout = if blocking {
        Duration::from_secs(HOOK_DEFAULT_BLOCK_TIMEOUT_SECS + 10)
    } else {
        Duration::from_secs(3)
    };
    let payload = serde_json::to_string(envelope).ok()?;

    if state.transport == "tcp" {
        let mut stream = std::net::TcpStream::connect(&state.endpoint).ok()?;
        let _ = stream.set_read_timeout(Some(read_timeout));
        let _ = stream.set_write_timeout(Some(Duration::from_secs(3)));
        stream.write_all(payload.as_bytes()).ok()?;
        stream.write_all(b"\n").ok()?;
        stream.flush().ok()?;
        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        reader.read_line(&mut line).ok()?;
        serde_json::from_str(&line).ok()
    } else {
        #[cfg(unix)]
        {
            let mut stream = std::os::unix::net::UnixStream::connect(&state.endpoint).ok()?;
            let _ = stream.set_read_timeout(Some(read_timeout));
            let _ = stream.set_write_timeout(Some(Duration::from_secs(3)));
            stream.write_all(payload.as_bytes()).ok()?;
            stream.write_all(b"\n").ok()?;
            stream.flush().ok()?;
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            reader.read_line(&mut line).ok()?;
            serde_json::from_str(&line).ok()
        }
        #[cfg(not(unix))]
        {
            None
        }
    }
}

pub fn normalize_cli_payload(
    cli: &str,
    event_override: Option<&str>,
    value: &Value,
) -> Option<HookEventPayload> {
    let raw_event = event_override
        .map(str::to_string)
        .or_else(|| {
            value
                .get("hook_event_name")
                .or_else(|| value.get("event"))
                .or_else(|| value.get("type"))
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .unwrap_or_default();

    let (kind, blocking) = match raw_event.to_ascii_lowercase().as_str() {
        "sessionstart" | "session_start" | "session.created" => {
            (HookEventKind::SessionStart, false)
        }
        "pretooluse" | "tool_start" | "before_tool" | "beforetool" => {
            (HookEventKind::ToolStart, false)
        }
        "posttooluse" | "tool_end" | "after_tool" | "aftertool" => (HookEventKind::ToolEnd, false),
        "permissionrequest" | "permission_request" => {
            (HookEventKind::PermissionRequest, cli == "claude")
        }
        "question_request" | "ask_question" => (HookEventKind::QuestionRequest, false),
        "stop" | "turn_complete" | "agent-turn-complete" | "afteragent" | "session.idle" => {
            (HookEventKind::TurnComplete, false)
        }
        "sessionend" | "session_end" | "session.deleted" => (HookEventKind::SessionEnd, false),
        "error" | "session.error" => (HookEventKind::Error, false),
        _ => return None,
    };

    let session_id = value
        .get("session_id")
        .or_else(|| value.get("sessionId"))
        .or_else(|| value.get("thread-id"))
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("{cli}-{}", std::process::id()));

    let cwd = value
        .get("cwd")
        .or_else(|| value.get("workspace"))
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| {
            std::env::current_dir()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_default()
        });

    let tool_name = value
        .get("tool_name")
        .or_else(|| value.get("toolName"))
        .or_else(|| value.get("tool"))
        .and_then(Value::as_str)
        .map(str::to_string);

    let tool_preview = value
        .get("tool_input")
        .or_else(|| value.get("toolInput"))
        .or_else(|| value.get("command"))
        .map(|input| {
            if let Some(s) = input.as_str() {
                truncate_preview(s, HOOK_TOOL_PREVIEW_MAX_CHARS)
            } else {
                truncate_preview(&input.to_string(), HOOK_TOOL_PREVIEW_MAX_CHARS)
            }
        });

    let message = value
        .get("message")
        .or_else(|| value.get("last-assistant-message"))
        .and_then(Value::as_str)
        .map(|s| truncate_preview(s, 200));

    let pid = std::env::var("PULSECODE_TERMINAL_PID")
        .ok()
        .and_then(|s| s.parse::<u32>().ok())
        .or_else(|| value.get("pid").and_then(Value::as_u64).map(|n| n as u32));

    Some(HookEventPayload {
        event: kind,
        cli: cli.to_string(),
        external_session_id: session_id,
        cwd,
        title: None,
        tool_name,
        tool_preview,
        request_id: value
            .get("request_id")
            .or_else(|| value.get("requestId"))
            .and_then(Value::as_str)
            .map(str::to_string),
        questions: None,
        message,
        pid,
        blocking,
        timestamp: Some(now_millis()),
    })
}

pub fn format_cli_output(
    cli: &str,
    event: HookEventKind,
    response: &HookDecisionResponse,
) -> Option<String> {
    if cli == "claude" && event == HookEventKind::PermissionRequest {
        let behavior = match response.decision.as_deref() {
            Some("allow") => "allow",
            Some("deny") => "deny",
            _ => return None,
        };
        let mut decision = json!({ "behavior": behavior });
        if behavior == "deny" {
            if let Some(ref reason) = response.reason {
                if !reason.trim().is_empty() {
                    decision["message"] = json!(reason.trim());
                }
            }
        }
        return Some(
            json!({
                "hookSpecificOutput": {
                    "hookEventName": "PermissionRequest",
                    "decision": decision
                }
            })
            .to_string(),
        );
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_claude_permission_request_and_formats_output() {
        let raw = json!({
            "hook_event_name": "PermissionRequest",
            "session_id": "claude-abc",
            "cwd": "/repo/app",
            "tool_name": "Bash",
            "tool_input": { "command": "rm -rf dist" }
        });
        let event = normalize_cli_payload("claude", None, &raw).unwrap();
        assert_eq!(event.event, HookEventKind::PermissionRequest);
        assert!(event.blocking);
        assert_eq!(event.external_session_id, "claude-abc");
        assert_eq!(event.tool_name.as_deref(), Some("Bash"));
        assert!(event.tool_preview.unwrap().contains("rm -rf dist"));

        let deny = HookDecisionResponse {
            ok: true,
            decision: Some("deny".into()),
            reason: Some("Keep dist".into()),
            skip: None,
            fallback: None,
            error: None,
        };
        let out = format_cli_output("claude", event.event, &deny).unwrap();
        let parsed: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(parsed["hookSpecificOutput"]["decision"]["behavior"], "deny");
        assert_eq!(
            parsed["hookSpecificOutput"]["decision"]["message"],
            "Keep dist"
        );
    }

    #[test]
    fn codex_notify_is_non_blocking_turn_complete() {
        let raw = json!({
            "type": "agent-turn-complete",
            "thread-id": "t-99",
            "cwd": "/repo",
            "last-assistant-message": "All tests pass"
        });
        let event = normalize_cli_payload("codex", None, &raw).unwrap();
        assert_eq!(event.event, HookEventKind::TurnComplete);
        assert!(!event.blocking);
        assert_eq!(event.external_session_id, "t-99");
    }
}
