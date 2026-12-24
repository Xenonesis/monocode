//! Command parsing for the public `pulsecode` CLI.
//!
//! The CLI is intentionally a thin JSON-RPC client: every command maps to one
//! daemon method and prints the daemon's `{ok,result}` / `{ok,error}` reply.
use std::path::PathBuf;
use std::time::Duration;

use serde_json::{json, Value};

pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(40);

#[derive(Debug, Clone)]
pub struct Call {
    pub method: String,
    pub params: Value,
    pub request_id: String,
    pub timeout: Duration,
    pub data_dir: Option<PathBuf>,
}

#[derive(Debug, Clone)]
pub struct WaitCommand {
    pub session_id: String,
    pub timeout: Duration,
    pub interval: Duration,
    pub data_dir: Option<PathBuf>,
}

#[derive(Debug, Clone)]
pub struct HandoffCommand {
    pub source_session_id: String,
    pub provider: String,
    pub model: Option<String>,
    pub extra_prompt: Option<String>,
    pub project_id: Option<String>,
    pub worktree_cwd: Option<String>,
    pub runtime_mode: Option<String>,
    pub session_id: String,
    pub request_id: String,
    pub timeout: Duration,
    pub data_dir: Option<PathBuf>,
}

#[derive(Debug, Clone)]
pub enum Command {
    Help(String),
    Call(Call),
    Wait(WaitCommand),
    Handoff(HandoffCommand),
}

const HELP: &str = r#"PulseCode CLI — control a running PulseCode daemon.

Usage: pulsecode-cli <command> [options]

Commands:
  status                              daemon health
  models list                         available providers, models and modes
  sessions list                       project sessions
  sessions read <id>                  read a conversation
  sessions start --prompt <text>      start a new harness session
  sessions send <id> <text>           send a follow-up message
  sessions wait <id>                  wait until a session is idle or blocked
  sessions stop <id>                  stop the active turn in a session
  sessions archive <id>               archive a session
  sessions delete <id>                delete a session (local CLI only)
  sessions handoff <id> --provider P  hand off context to another harness
  worktrees list                      working copies in --cwd
  worktrees create <branch>           create a working copy (--base, --existing)
  approvals list                      Pulse tasks waiting for a decision
  approvals respond <id> <request> allow|deny
  preview open <url>                  open the embedded App Preview
  mcp                                 MCP stdio server
  call <method> [--json JSON]         raw daemon JSON-RPC method

Options:
  --prompt TEXT       prompt text for sessions start / extra note for handoff
  --provider NAME     target harness provider (e.g. claude, codex, pi)
  --model ID          target model ID
  --project-id ID     project identifier for sessions start / handoff
  --session-id ID     explicit session ID for sessions start / handoff
  --runtime-mode MODE permission mode override
  --worktree-cwd PATH existing worktree checkout path
  --cwd PATH          project directory for worktrees (default: current directory)
  --base REF          base branch/ref for worktrees create
  --existing          use an existing branch for worktrees create
  --interval MS       polling interval for sessions wait (default: 1000)
  --data-dir PATH     daemon data directory; defaults to the live lock file
  --request-id ID     reuse an id when retrying an uncertain mutation
  --timeout SECS      daemon reply / wait timeout (default: 40; wait: 120)
  --help              this help

Examples:
  pulsecode-cli status
  pulsecode-cli models list
  pulsecode-cli sessions list
  pulsecode-cli sessions start --prompt "Inspect the API" --provider codex
  pulsecode-cli sessions wait session_123 --timeout 120
  pulsecode-cli sessions read session_123
  pulsecode-cli sessions send session_123 "Run the focused tests"
  pulsecode-cli sessions handoff session_123 --provider claude --prompt "Review changes"
  pulsecode-cli sessions stop session_123
  pulsecode-cli sessions archive session_123
  pulsecode-cli worktrees create feature/login --base HEAD
  pulsecode-cli approvals respond pulse_1 7 allow
  pulsecode-cli preview open http://localhost:4100

Output is one JSON line. Exit code 0 means "ok":true.
"#;

fn current_dir() -> Result<PathBuf, String> {
    std::env::current_dir().map_err(|e| format!("Cannot read current directory: {e}"))
}

fn new_id(prefix: &str) -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    format!("{prefix}-{}-{nanos}", std::process::id())
}

fn new_request_id() -> String {
    new_id("cli")
}

fn unknown(command: &str) -> String {
    format!("Unknown command: {command}. Run `pulsecode-cli --help` for usage.")
}

/// Parses CLI arguments into a daemon call or help text.
pub fn parse(args: Vec<String>) -> Result<Command, String> {
    let mut positional = Vec::new();
    let mut data_dir: Option<PathBuf> = None;
    let mut cwd: Option<PathBuf> = None;
    let mut base: Option<String> = None;
    let mut existing = false;
    let mut request_id: Option<String> = None;
    let mut timeout = DEFAULT_TIMEOUT;
    let mut raw_json: Option<String> = None;
    let mut prompt: Option<String> = None;
    let mut provider: Option<String> = None;
    let mut model: Option<String> = None;
    let mut project_id: Option<String> = None;
    let mut session_id: Option<String> = None;
    let mut runtime_mode: Option<String> = None;
    let mut worktree_cwd: Option<String> = None;
    let mut interval = Duration::from_millis(1000);
    let mut explicit_timeout = false;
    let mut index = 0usize;

    while index < args.len() {
        let arg = args[index].as_str();
        match arg {
            "--help" | "-h" | "help" => return Ok(Command::Help(HELP.to_string())),
            "--data-dir" => {
                let value = args.get(index + 1).ok_or("--data-dir needs a value")?;
                data_dir = Some(PathBuf::from(value));
                index += 2;
            }
            "--cwd" => {
                let value = args.get(index + 1).ok_or("--cwd needs a value")?;
                cwd = Some(PathBuf::from(value));
                index += 2;
            }
            "--base" => {
                let value = args.get(index + 1).ok_or("--base needs a value")?;
                base = Some(value.clone());
                index += 2;
            }
            "--request-id" => {
                let value = args.get(index + 1).ok_or("--request-id needs a value")?;
                request_id = Some(value.clone());
                index += 2;
            }
            "--prompt" => {
                let value = args.get(index + 1).ok_or("--prompt needs a value")?;
                prompt = Some(value.clone());
                index += 2;
            }
            "--provider" => {
                let value = args.get(index + 1).ok_or("--provider needs a value")?;
                provider = Some(value.clone());
                index += 2;
            }
            "--model" => {
                let value = args.get(index + 1).ok_or("--model needs a value")?;
                model = Some(value.clone());
                index += 2;
            }
            "--project-id" => {
                let value = args.get(index + 1).ok_or("--project-id needs a value")?;
                project_id = Some(value.clone());
                index += 2;
            }
            "--session-id" => {
                let value = args.get(index + 1).ok_or("--session-id needs a value")?;
                session_id = Some(value.clone());
                index += 2;
            }
            "--runtime-mode" => {
                let value = args.get(index + 1).ok_or("--runtime-mode needs a value")?;
                runtime_mode = Some(value.clone());
                index += 2;
            }
            "--worktree-cwd" => {
                let value = args.get(index + 1).ok_or("--worktree-cwd needs a value")?;
                worktree_cwd = Some(value.clone());
                index += 2;
            }
            "--interval" => {
                let value = args.get(index + 1).ok_or("--interval needs a value")?;
                let ms: u64 = value
                    .parse()
                    .map_err(|_| "--interval must be a number of milliseconds")?;
                if !(100..=30_000).contains(&ms) {
                    return Err("--interval must be between 100 and 30000 milliseconds".into());
                }
                interval = Duration::from_millis(ms);
                index += 2;
            }
            "--timeout" => {
                let value = args.get(index + 1).ok_or("--timeout needs a value")?;
                let seconds: u64 = value
                    .parse()
                    .map_err(|_| "--timeout must be a number of seconds")?;
                if !(1..=600).contains(&seconds) {
                    return Err("--timeout must be between 1 and 600 seconds".into());
                }
                timeout = Duration::from_secs(seconds);
                explicit_timeout = true;
                index += 2;
            }
            "--json" => {
                let value = args.get(index + 1).ok_or("--json needs a JSON object")?;
                raw_json = Some(value.clone());
                index += 2;
            }
            "--existing" => {
                existing = true;
                index += 1;
            }
            value if value.starts_with("--") => {
                return Err(format!("Unknown option: {value}"));
            }
            value => {
                positional.push(value.to_string());
                index += 1;
            }
        }
    }

    if positional.is_empty() {
        return Ok(Command::Help(HELP.to_string()));
    }

    let request_id = request_id.unwrap_or_else(new_request_id);
    let project_dir = || cwd.clone().map(Ok).unwrap_or_else(current_dir);
    let call = |method: &'static str, params: Value| -> Result<Command, String> {
        Ok(Command::Call(Call {
            method: method.to_string(),
            params,
            request_id: request_id.clone(),
            timeout,
            data_dir: data_dir.clone(),
        }))
    };

    match positional[0].as_str() {
        "status" if positional.len() == 1 => call("system.health", json!({})),
        "models" => match positional.get(1).map(String::as_str) {
            Some("list") if positional.len() == 2 => call("models.list", json!({})),
            Some(other) => Err(unknown(&format!("models {other}"))),
            None => Err("models needs list".into()),
        },
        "sessions" => match positional.get(1).map(String::as_str) {
            Some("list") if positional.len() == 2 => call("sessions.list", json!({})),
            Some("read") if positional.len() == 3 => call(
                "conversation.read",
                json!({ "conversationId": positional[2] }),
            ),
            Some("start") if positional.len() == 2 => {
                let text = prompt
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .ok_or("sessions start needs --prompt <text>")?;
                let resolved_project = match project_id {
                    Some(id) => id,
                    None => project_dir()?.to_string_lossy().to_string(),
                };
                let mut params = json!({
                    "sessionId": session_id.unwrap_or_else(|| new_id("session")),
                    "projectId": resolved_project,
                    "text": text,
                });
                if let Some(harness) = &provider {
                    params["harness"] = json!(harness);
                }
                if let Some(model) = &model {
                    params["model"] = json!(model);
                }
                if let Some(runtime_mode) = &runtime_mode {
                    params["runtimeMode"] = json!(runtime_mode);
                }
                if let Some(worktree_cwd) = &worktree_cwd {
                    params["worktreeCwd"] = json!(worktree_cwd);
                }
                call("session.start", params)
            }
            Some("send") if positional.len() >= 4 => {
                let text = positional[3..].join(" ");
                if text.trim().is_empty() {
                    return Err("sessions send needs a non-empty message".into());
                }
                call(
                    "conversation.send",
                    json!({ "conversationId": positional[2], "text": text }),
                )
            }
            Some("wait") if positional.len() == 3 => Ok(Command::Wait(WaitCommand {
                session_id: positional[2].clone(),
                timeout: if explicit_timeout {
                    timeout
                } else {
                    Duration::from_secs(120)
                },
                interval,
                data_dir,
            })),
            Some("stop") if positional.len() == 3 => {
                call("session.cancel", json!({ "conversationId": positional[2] }))
            }
            Some("archive") if positional.len() == 3 => call(
                "session.archive",
                json!({ "conversationId": positional[2] }),
            ),
            Some("delete") if positional.len() == 3 => {
                call("session.delete", json!({ "conversationId": positional[2] }))
            }
            Some("handoff") if positional.len() == 3 => {
                let target_provider = provider
                    .filter(|p| !p.trim().is_empty())
                    .ok_or("sessions handoff needs --provider <name>")?;
                Ok(Command::Handoff(HandoffCommand {
                    source_session_id: positional[2].clone(),
                    provider: target_provider,
                    model,
                    extra_prompt: prompt,
                    project_id,
                    worktree_cwd,
                    runtime_mode,
                    session_id: session_id.unwrap_or_else(|| new_id("session")),
                    request_id,
                    timeout,
                    data_dir,
                }))
            }
            Some(other) => Err(unknown(&format!("sessions {other}"))),
            None => Err(
                "sessions needs list, read, start, send, wait, stop, archive, delete or handoff"
                    .into(),
            ),
        },
        "worktrees" => match positional.get(1).map(String::as_str) {
            Some("list") if positional.len() == 2 => call(
                "worktrees.list",
                json!({ "cwd": project_dir()?.to_string_lossy() }),
            ),
            Some("create") if positional.len() == 3 => {
                let mut params = json!({
                    "cwd": project_dir()?.to_string_lossy(),
                    "branch": positional[2],
                    "existing": existing,
                });
                if let Some(base) = &base {
                    params["base"] = json!(base);
                }
                call("worktrees.create", params)
            }
            Some(other) => Err(unknown(&format!("worktrees {other}"))),
            None => Err("worktrees needs list or create".into()),
        },
        "approvals" => match positional.get(1).map(String::as_str) {
            Some("list") if positional.len() == 2 => call("pulses.list", json!({})),
            Some("respond") if positional.len() == 5 => {
                let decision = positional[4].as_str();
                if decision != "allow" && decision != "deny" {
                    return Err("approvals respond needs allow or deny".into());
                }
                call(
                    "pulses.respond",
                    json!({
                        "pulseId": positional[2],
                        "requestId": positional[3],
                        "decision": decision,
                    }),
                )
            }
            Some(other) => Err(unknown(&format!("approvals {other}"))),
            None => Err("approvals needs list or respond".into()),
        },
        "preview" => match positional.get(1).map(String::as_str) {
            Some("open") if positional.len() == 3 => {
                call("preview.open", json!({ "url": positional[2] }))
            }
            Some(other) => Err(unknown(&format!("preview {other}"))),
            None => Err("preview needs open".into()),
        },
        "call" if positional.len() >= 2 => {
            let params = match raw_json {
                Some(raw) => {
                    let parsed: Value =
                        serde_json::from_str(&raw).map_err(|e| format!("Invalid JSON: {e}"))?;
                    if !parsed.is_object() {
                        return Err("--json must be a JSON object".into());
                    }
                    parsed
                }
                None => json!({}),
            };
            Ok(Command::Call(Call {
                method: positional[1].clone(),
                params,
                request_id,
                timeout,
                data_dir,
            }))
        }
        other => Err(unknown(other)),
    }
}
