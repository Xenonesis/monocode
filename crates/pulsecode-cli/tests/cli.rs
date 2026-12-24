use pulsecode_cli::{parse, Call, Command};

fn call(args: &[&str]) -> Call {
    let parsed = parse(args.iter().map(|arg| (*arg).to_string()).collect()).expect("parse");
    match parsed {
        Command::Call(call) => call,
        other => panic!("expected a call, got {other:?}"),
    }
}

#[test]
fn sessions_send_maps_to_the_daemon_conversation_contract() {
    let call = call(&["sessions", "send", "abc", "hello", "world"]);
    assert_eq!(call.method, "conversation.send");
    assert_eq!(
        call.params,
        serde_json::json!({ "conversationId": "abc", "text": "hello world" })
    );
}

#[test]
fn sessions_read_and_list_map_to_real_methods() {
    let read = call(&["sessions", "read", "abc"]);
    assert_eq!(read.method, "conversation.read");
    assert_eq!(read.params, serde_json::json!({ "conversationId": "abc" }));

    let list = call(&["sessions", "list"]);
    assert_eq!(list.method, "sessions.list");
    assert_eq!(list.params, serde_json::json!({}));
}

#[test]
fn worktrees_use_cwd_base_and_existing_flags() {
    let created = call(&[
        "worktrees",
        "create",
        "feature/login",
        "--cwd",
        "C:/repo",
        "--base",
        "main",
        "--existing",
    ]);
    assert_eq!(created.method, "worktrees.create");
    assert_eq!(
        created.params,
        serde_json::json!({
            "cwd": "C:/repo",
            "branch": "feature/login",
            "base": "main",
            "existing": true,
        })
    );

    let listed = call(&["worktrees", "list", "--cwd", "C:/repo"]);
    assert_eq!(listed.method, "worktrees.list");
    assert_eq!(listed.params, serde_json::json!({ "cwd": "C:/repo" }));
}

#[test]
fn approval_response_requires_allow_or_deny() {
    let call = call(&[
        "approvals",
        "respond",
        "pulse_1",
        "7",
        "allow",
        "--request-id",
        "retry-1",
    ]);
    assert_eq!(call.method, "pulses.respond");
    assert_eq!(
        call.params,
        serde_json::json!({
            "pulseId": "pulse_1",
            "requestId": "7",
            "decision": "allow",
        })
    );
    assert_eq!(call.request_id, "retry-1");

    assert!(parse(vec![
        "approvals".into(),
        "respond".into(),
        "p".into(),
        "1".into(),
        "maybe".into(),
    ])
    .is_err());
}

#[test]
fn preview_and_status_map_to_daemon_methods() {
    let preview = call(&["preview", "open", "http://localhost:4100"]);
    assert_eq!(preview.method, "preview.open");
    assert_eq!(
        preview.params,
        serde_json::json!({ "url": "http://localhost:4100" })
    );

    let status = call(&["status"]);
    assert_eq!(status.method, "system.health");
    assert_eq!(status.params, serde_json::json!({}));
}

#[test]
fn data_dir_timeout_and_raw_call_are_supported() {
    let call = call(&[
        "call",
        "system.capabilities",
        "--json",
        "{\"detail\":true}",
        "--data-dir",
        "C:/data",
        "--timeout",
        "5",
    ]);
    assert_eq!(call.method, "system.capabilities");
    assert_eq!(call.params, serde_json::json!({ "detail": true }));
    assert_eq!(call.data_dir, Some("C:/data".into()));
    assert_eq!(call.timeout.as_secs(), 5);
}

#[test]
fn help_and_unknown_commands_are_explicit() {
    assert!(matches!(
        parse(vec!["--help".into()]).unwrap(),
        Command::Help(_)
    ));
    let error = parse(vec!["nope".into()]).unwrap_err();
    assert!(error.contains("Unknown command"));
}

#[test]
fn models_and_session_lifecycle_commands_map_correctly() {
    let models = call(&["models", "list"]);
    assert_eq!(models.method, "models.list");
    assert_eq!(models.params, serde_json::json!({}));

    let stop = call(&["sessions", "stop", "s1"]);
    assert_eq!(stop.method, "session.cancel");
    assert_eq!(stop.params, serde_json::json!({ "conversationId": "s1" }));

    let archive = call(&["sessions", "archive", "s1"]);
    assert_eq!(archive.method, "session.archive");
    assert_eq!(
        archive.params,
        serde_json::json!({ "conversationId": "s1" })
    );

    let delete = call(&["sessions", "delete", "s1"]);
    assert_eq!(delete.method, "session.delete");
    assert_eq!(delete.params, serde_json::json!({ "conversationId": "s1" }));
}

#[test]
fn sessions_start_maps_options_and_requires_prompt() {
    let started = call(&[
        "sessions",
        "start",
        "--prompt",
        "Fix bug",
        "--project-id",
        "proj_1",
        "--provider",
        "codex",
        "--model",
        "gpt-5",
        "--session-id",
        "sess_fixed",
    ]);
    assert_eq!(started.method, "session.start");
    assert_eq!(
        started.params,
        serde_json::json!({
            "sessionId": "sess_fixed",
            "projectId": "proj_1",
            "text": "Fix bug",
            "harness": "codex",
            "model": "gpt-5",
        })
    );

    assert!(parse(vec!["sessions".into(), "start".into()]).is_err());
}

#[test]
fn wait_and_handoff_parse_and_execute_cleanly() {
    let parsed_wait = parse(vec![
        "sessions".into(),
        "wait".into(),
        "s1".into(),
        "--timeout".into(),
        "10".into(),
        "--interval".into(),
        "250".into(),
    ])
    .unwrap();
    match parsed_wait {
        Command::Wait(w) => {
            assert_eq!(w.session_id, "s1");
            assert_eq!(w.timeout.as_secs(), 10);
            assert_eq!(w.interval.as_millis(), 250);
        }
        _ => panic!("expected Wait command"),
    }

    let waited = pulsecode_cli::commands::wait_with(
        "s1",
        std::time::Duration::from_secs(5),
        std::time::Duration::from_millis(100),
        &|method, _| match method {
            "sessions.get" => Ok(serde_json::json!({ "ok": true, "result": { "busy": false } })),
            "conversation.read" => {
                Ok(serde_json::json!({ "ok": true, "result": { "id": "s1", "messages": [] } }))
            }
            other => Err(format!("unexpected {other}")),
        },
        &|_| {},
    );
    assert_eq!(waited["ok"], true);
    assert_eq!(waited["result"]["reason"], "idle");

    let parsed_handoff = parse(vec![
        "sessions".into(),
        "handoff".into(),
        "src_1".into(),
        "--provider".into(),
        "claude".into(),
        "--prompt".into(),
        "Review diff".into(),
        "--session-id".into(),
        "dst_1".into(),
    ])
    .unwrap();
    match parsed_handoff {
        Command::Handoff(cmd) => {
            let result = pulsecode_cli::commands::handoff_with(&cmd, &|method, params| {
                if method == "conversation.read" {
                    Ok(serde_json::json!({
                        "ok": true,
                        "result": {
                            "projectId": "C:/repo",
                            "title": "Auth work",
                            "harness": "codex",
                            "model": "gpt-5",
                            "messages": [
                                { "role": "user", "text": "Implement login" },
                                { "role": "assistant", "text": "Added auth middleware" }
                            ]
                        }
                    }))
                } else {
                    assert_eq!(method, "session.start");
                    assert_eq!(params["sessionId"], "dst_1");
                    assert_eq!(params["projectId"], "C:/repo");
                    assert_eq!(params["harness"], "claude");
                    let prompt = params["text"].as_str().unwrap();
                    assert!(prompt.contains("src_1"));
                    assert!(prompt.contains("Added auth middleware"));
                    assert!(prompt.contains("Review diff"));
                    Ok(serde_json::json!({ "ok": true, "result": { "sessionId": "dst_1" } }))
                }
            });
            assert_eq!(result["ok"], true);
            assert_eq!(result["result"]["sessionId"], "dst_1");
        }
        _ => panic!("expected Handoff command"),
    }
}
