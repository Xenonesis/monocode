//! Executes a parsed CLI command against the daemon.
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use crate::args::{Call, HandoffCommand, WaitCommand};

fn print_response(response: Value) -> i32 {
    let ok = response.get("ok").and_then(Value::as_bool) == Some(true);
    crate::write_stdout(&response.to_string());
    if ok {
        0
    } else {
        1
    }
}

/// Calls the daemon and prints exactly one JSON line.
pub fn execute(call: &Call) -> i32 {
    match pulsecode_daemon::ctl::call_blocking_with_data_dir(
        &call.method,
        &call.params,
        &call.request_id,
        call.timeout,
        call.data_dir.clone(),
    ) {
        Ok(response) => print_response(response),
        Err(error) => print_response(json!({
            "ok": false,
            "error": error,
            "requestId": call.request_id,
        })),
    }
}

fn daemon_result(response: &Value) -> &Value {
    response.get("result").unwrap_or(response)
}

/// Returns a terminal wait reason when a session is no longer actively running.
pub fn wait_stop_reason(status_value: &Value, read_value: &Value) -> Option<&'static str> {
    let result = daemon_result(status_value);
    let read_result = daemon_result(read_value);
    let has_truthy = |obj: &Value, key: &str| {
        obj.get(key)
            .is_some_and(|v| !v.is_null() && v.as_bool() != Some(false))
    };
    if has_truthy(result, "pendingApproval")
        || has_truthy(result, "pendingQuestion")
        || has_truthy(read_result, "pendingApproval")
        || has_truthy(read_result, "pendingQuestion")
        || has_truthy(read_result, "question")
    {
        return Some("blocked");
    }

    let status = result
        .get("status")
        .and_then(Value::as_str)
        .or_else(|| read_result.get("status").and_then(Value::as_str))
        .unwrap_or("");
    let busy = result
        .get("busy")
        .and_then(Value::as_bool)
        .or_else(|| result.get("running").and_then(Value::as_bool))
        .or_else(|| read_result.get("busy").and_then(Value::as_bool))
        .or_else(|| read_result.get("running").and_then(Value::as_bool));

    match status.to_ascii_lowercase().as_str() {
        "blocked" | "awaiting_approval" | "waiting" => return Some("blocked"),
        "failed" | "error" => return Some("error"),
        "stopped" | "cancelled" | "canceled" => return Some("stopped"),
        "idle" | "completed" | "done" => return Some("idle"),
        _ => {}
    }
    if busy == Some(false) {
        return Some("idle");
    }
    None
}

/// Polls a session until it reaches a non-busy state or times out.
pub fn wait_with(
    session_id: &str,
    timeout: Duration,
    interval: Duration,
    call: &dyn Fn(&str, &Value) -> Result<Value, String>,
    sleep: &dyn Fn(Duration),
) -> Value {
    let start = Instant::now();
    loop {
        let status_resp = call("sessions.get", &json!({ "sessionId": session_id }));
        let read_resp = call(
            "conversation.read",
            &json!({ "conversationId": session_id }),
        );
        match (status_resp, read_resp) {
            (Ok(status_val), Ok(read_val)) => {
                let status_failed = status_val.get("ok").and_then(Value::as_bool) == Some(false);
                let read_failed = read_val.get("ok").and_then(Value::as_bool) == Some(false);
                if status_failed && read_failed {
                    let message = read_val
                        .get("error")
                        .and_then(Value::as_str)
                        .or_else(|| status_val.get("error").and_then(Value::as_str))
                        .unwrap_or("Failed to query session state");
                    return json!({
                        "ok": false,
                        "error": message,
                    });
                }
                if let Some(reason) = wait_stop_reason(&status_val, &read_val) {
                    return json!({
                        "ok": true,
                        "result": {
                            "sessionId": session_id,
                            "reason": reason,
                            "session": daemon_result(&status_val),
                            "conversation": daemon_result(&read_val),
                        }
                    });
                }
            }
            (Err(err), _) | (_, Err(err)) => {
                return json!({
                    "ok": false,
                    "error": err,
                });
            }
        }
        if start.elapsed() >= timeout {
            return json!({
                "ok": false,
                "error": format!("Timed out waiting for session '{session_id}' after {}s", timeout.as_secs()),
            });
        }
        let remaining = timeout.saturating_sub(start.elapsed());
        sleep(interval.min(remaining));
    }
}

/// Builds a compact handoff prompt from a source session's conversation payload.
pub fn build_handoff_prompt(
    source_session_id: &str,
    source_read: &Value,
    extra_prompt: Option<&str>,
) -> String {
    let data = daemon_result(source_read);
    let title = data.get("title").and_then(Value::as_str).unwrap_or("");
    let harness = data.get("harness").and_then(Value::as_str).unwrap_or("");
    let model = data.get("model").and_then(Value::as_str).unwrap_or("");

    let mut out = String::new();
    out.push_str(&format!("Handoff from session {source_session_id}"));
    if !title.is_empty() {
        out.push_str(&format!(" (\"{title}\")"));
    }
    if !harness.is_empty() || !model.is_empty() {
        out.push_str(&format!(
            " [{} {}]",
            harness,
            if model.is_empty() { "" } else { model }
        ));
    }
    out.push_str(".\n");

    let items = data
        .get("messages")
        .or_else(|| data.get("blocks"))
        .and_then(Value::as_array);
    if let Some(items) = items {
        let mut excerpts = Vec::new();
        for item in items.iter().rev().take(6).rev() {
            let role = item
                .get("role")
                .or_else(|| item.get("kind"))
                .and_then(Value::as_str)
                .unwrap_or("message");
            let text = item
                .get("text")
                .or_else(|| item.get("content"))
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim();
            if text.is_empty() {
                continue;
            }
            let snippet: String = text.chars().take(600).collect();
            let suffix = if text.chars().count() > 600 {
                "..."
            } else {
                ""
            };
            excerpts.push(format!("- {role}: {snippet}{suffix}"));
        }
        if !excerpts.is_empty() {
            out.push_str("\nRecent context:\n");
            out.push_str(&excerpts.join("\n"));
            out.push('\n');
        }
    }

    if let Some(extra) = extra_prompt.map(str::trim).filter(|s| !s.is_empty()) {
        out.push_str("\nTask:\n");
        out.push_str(extra);
    } else {
        out.push_str("\nContinue from the context above.");
    }
    out
}

/// Runs `sessions handoff` over any daemon call implementation.
pub fn handoff_with(
    cmd: &HandoffCommand,
    call: &dyn Fn(&str, &Value) -> Result<Value, String>,
) -> Value {
    let read_val = match call(
        "conversation.read",
        &json!({ "conversationId": cmd.source_session_id }),
    ) {
        Ok(v) => v,
        Err(err) => return json!({ "ok": false, "error": err }),
    };
    if read_val.get("ok").and_then(Value::as_bool) == Some(false) {
        return read_val;
    }

    let data = daemon_result(&read_val);
    let project_id = cmd
        .project_id
        .clone()
        .or_else(|| {
            data.get("projectId")
                .and_then(Value::as_str)
                .map(String::from)
        })
        .unwrap_or_default();
    if project_id.is_empty() {
        return json!({
            "ok": false,
            "error": "Could not determine projectId from source session; pass --project-id",
        });
    }

    let text = build_handoff_prompt(
        &cmd.source_session_id,
        &read_val,
        cmd.extra_prompt.as_deref(),
    );
    let mut params = json!({
        "sessionId": cmd.session_id,
        "projectId": project_id,
        "text": text,
        "harness": cmd.provider,
    });
    if let Some(model) = &cmd.model {
        params["model"] = json!(model);
    }
    if let Some(runtime_mode) = &cmd.runtime_mode {
        params["runtimeMode"] = json!(runtime_mode);
    }
    if let Some(worktree_cwd) = &cmd.worktree_cwd {
        params["worktreeCwd"] = json!(worktree_cwd);
    }

    match call("session.start", &params) {
        Ok(v) => v,
        Err(err) => json!({ "ok": false, "error": err }),
    }
}

pub fn execute_wait(cmd: &WaitCommand) -> i32 {
    let call = |method: &str, params: &Value| {
        pulsecode_daemon::ctl::call_blocking_with_data_dir(
            method,
            params,
            &format!("cli-wait-{}", std::process::id()),
            Duration::from_secs(15),
            cmd.data_dir.clone(),
        )
    };
    let response = wait_with(
        &cmd.session_id,
        cmd.timeout,
        cmd.interval,
        &call,
        &std::thread::sleep,
    );
    print_response(response)
}

pub fn execute_handoff(cmd: &HandoffCommand) -> i32 {
    let call = |method: &str, params: &Value| {
        pulsecode_daemon::ctl::call_blocking_with_data_dir(
            method,
            params,
            &cmd.request_id,
            cmd.timeout,
            cmd.data_dir.clone(),
        )
    };
    let response = handoff_with(cmd, &call);
    print_response(response)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wait_with_sends_session_id_and_stops_on_conversation_busy_false() {
        let seen_key = std::cell::RefCell::new(None::<String>);
        let response = wait_with(
            "sess-1",
            Duration::from_secs(5),
            Duration::from_millis(10),
            &|method, params| {
                if method == "sessions.get" {
                    *seen_key.borrow_mut() = params
                        .get("sessionId")
                        .and_then(Value::as_str)
                        .map(str::to_string);
                    return Ok(json!({ "ok": true, "result": { "id": "sess-1" } }));
                }
                Ok(json!({
                    "ok": true,
                    "result": { "id": "sess-1", "busy": false, "question": null }
                }))
            },
            &|_| {},
        );
        assert_eq!(seen_key.borrow().as_deref(), Some("sess-1"));
        assert_eq!(response["ok"], true);
        assert_eq!(response["result"]["reason"], "idle");
    }

    #[test]
    fn wait_with_fails_immediately_when_both_queries_return_ok_false() {
        let calls = std::cell::Cell::new(0usize);
        let response = wait_with(
            "missing",
            Duration::from_secs(5),
            Duration::from_millis(10),
            &|_, _| {
                calls.set(calls.get() + 1);
                Ok(json!({ "ok": false, "error": "Session not found" }))
            },
            &|_| {},
        );
        assert_eq!(calls.get(), 2);
        assert_eq!(response["ok"], false);
        assert_eq!(response["error"], "Session not found");
    }
}
