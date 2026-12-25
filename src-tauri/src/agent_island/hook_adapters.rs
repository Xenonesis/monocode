//! Opt-in Tier-1 external CLI hook installers and Hook Doctor diagnostics.
//! Preserves all user-defined existing hooks with backup + atomic writes.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use super::hook_protocol::write_owner_only_file;
use super::hook_server::HookServerStatus;

const HOOK_MARKER: &str = "hook-bridge";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliHookCapabilities {
    pub supports_blocking_approvals: bool,
    pub supports_questions: bool,
    pub supports_quick_reply: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliHookStatus {
    pub id: String,
    pub name: String,
    pub config_path: String,
    pub config_exists: bool,
    pub installed: bool,
    pub healthy: bool,
    pub capabilities: CliHookCapabilities,
    pub status_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HookDoctorReport {
    pub bridge_executable: String,
    pub bridge_available: bool,
    pub wsl_interop_note: Option<String>,
    pub server: HookServerStatus,
    pub clis: Vec<CliHookStatus>,
}

fn home_dir() -> Result<PathBuf, String> {
    #[cfg(windows)]
    let base = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from);
    #[cfg(not(windows))]
    let base = std::env::var_os("HOME").map(PathBuf::from);
    base.ok_or_else(|| "Could not determine user home directory.".to_string())
}

fn current_bridge_command(cli: &str, event: Option<&str>) -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|err| err.to_string())?;
    let exe_str = exe.to_string_lossy();
    let quoted = if exe_str.contains(' ') {
        format!("\"{exe_str}\"")
    } else {
        exe_str.to_string()
    };
    if let Some(ev) = event {
        Ok(format!("{quoted} {HOOK_MARKER} --cli {cli} --event {ev}"))
    } else {
        Ok(format!("{quoted} {HOOK_MARKER} --cli {cli}"))
    }
}

pub fn cli_config_path(cli: &str) -> Result<PathBuf, String> {
    let home = home_dir()?;
    match cli {
        "claude" => Ok(home.join(".claude").join("settings.json")),
        "codex" => Ok(home.join(".codex").join("hooks.json")),
        "opencode" => Ok(home
            .join(".config")
            .join("opencode")
            .join("plugins")
            .join("pulsecode-island.js")),
        "gemini" => Ok(home.join(".gemini").join("settings.json")),
        _ => Err(format!("Unsupported CLI adapter: {cli}")),
    }
}

pub fn cli_capabilities(cli: &str) -> CliHookCapabilities {
    match cli {
        "claude" => CliHookCapabilities {
            supports_blocking_approvals: true,
            supports_questions: false,
            supports_quick_reply: false,
        },
        _ => CliHookCapabilities {
            supports_blocking_approvals: false,
            supports_questions: false,
            supports_quick_reply: false,
        },
    }
}

fn is_pulsecode_command(cmd: &str) -> bool {
    cmd.contains(HOOK_MARKER) && cmd.contains("--cli")
}

fn backup_file_if_exists(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Ok(());
    }
    let backup_path = path.with_extension("json.pulsecode.bak");
    fs::copy(path, backup_path).map_err(|err| format!("Could not create config backup: {err}"))?;
    Ok(())
}

pub fn merge_json_hooks(
    existing: Value,
    cli: &str,
    exe_cmd_builder: impl Fn(&str) -> String,
) -> Result<Value, String> {
    let mut root = match existing {
        Value::Object(map) => map,
        Value::Null => Map::new(),
        _ => return Err("Existing config root must be a JSON object.".to_string()),
    };

    let events: &[&str] = match cli {
        "claude" => &[
            "SessionStart",
            "PreToolUse",
            "PostToolUse",
            "PermissionRequest",
            "Stop",
            "SessionEnd",
        ],
        "gemini" => &["BeforeTool", "AfterTool", "AfterAgent"],
        "codex" => &["session_start", "agent-turn-complete", "session_end"],
        _ => return Err(format!("JSON hook merge not used for {cli}")),
    };

    let hooks_val = root.entry("hooks").or_insert_with(|| json!({}));
    let hooks_obj = hooks_val
        .as_object_mut()
        .ok_or_else(|| "Existing \"hooks\" field must be a JSON object.".to_string())?;

    for ev in events {
        let entry = hooks_obj
            .entry((*ev).to_string())
            .or_insert_with(|| json!([]));
        let arr = entry
            .as_array_mut()
            .ok_or_else(|| format!("Existing hooks.{ev} field must be an array."))?;
        // Remove previous PulseCode entries so reinstall is idempotent.
        arr.retain(|item| !entry_has_pulsecode_hook(item, cli));
        let cmd = exe_cmd_builder(ev);
        arr.push(json!({
            "hooks": [
                {
                    "type": "command",
                    "command": cmd
                }
            ]
        }));
    }

    Ok(Value::Object(root))
}

pub fn remove_json_hooks(existing: Value, cli: &str) -> Result<Value, String> {
    let mut root = match existing {
        Value::Object(map) => map,
        _ => return Ok(existing),
    };
    if let Some(hooks_obj) = root.get_mut("hooks").and_then(Value::as_object_mut) {
        let keys: Vec<String> = hooks_obj.keys().cloned().collect();
        for key in keys {
            if let Some(arr) = hooks_obj.get_mut(&key).and_then(Value::as_array_mut) {
                arr.retain(|item| !entry_has_pulsecode_hook(item, cli));
                if arr.is_empty() {
                    hooks_obj.remove(&key);
                }
            }
        }
        if hooks_obj.is_empty() {
            root.remove("hooks");
        }
    }
    Ok(Value::Object(root))
}

fn entry_has_pulsecode_hook(item: &Value, cli: &str) -> bool {
    let marker = format!("--cli {cli}");
    if let Some(cmd) = item.get("command").and_then(Value::as_str) {
        if is_pulsecode_command(cmd) && cmd.contains(&marker) {
            return true;
        }
    }
    if let Some(nested) = item.get("hooks").and_then(Value::as_array) {
        return nested.iter().any(|h| {
            h.get("command")
                .and_then(Value::as_str)
                .map(|cmd| is_pulsecode_command(cmd) && cmd.contains(&marker))
                .unwrap_or(false)
        });
    }
    false
}

fn opencode_plugin_source(bridge_cmd: &str) -> String {
    let escaped = bridge_cmd.replace('\\', "\\\\").replace('"', "\\\"");
    format!(
        r#"// Managed by PulseCode Agent Island (safe to remove via Settings)
import {{ spawn }} from "node:child_process";

const BRIDGE_CMD = "{escaped}";

function notify(event, payload) {{
  try {{
    const child = spawn(BRIDGE_CMD, [], {{
      shell: true,
      stdio: ["pipe", "ignore", "ignore"],
      detached: true,
    }});
    child.stdin.end(JSON.stringify({{ event, ...payload }}));
    child.unref();
  }} catch {{}}
}}

export const PulseCodeIslandPlugin = async () => ({{
  event: async ({{ event }}) => {{
    if (!event?.type) return;
    if (
      event.type === "session.created" ||
      event.type === "session.idle" ||
      event.type === "session.deleted" ||
      event.type === "session.error"
    ) {{
      notify(event.type, {{
        sessionId: event.properties?.sessionID ?? event.properties?.info?.id,
        cwd: process.cwd(),
      }});
    }}
  }},
}});
"#
    )
}

pub fn install_cli_hook(cli: &str) -> Result<CliHookStatus, String> {
    let path = cli_config_path(cli)?;
    if cli == "opencode" {
        let cmd = current_bridge_command("opencode", None)?;
        let source = opencode_plugin_source(&cmd);
        write_owner_only_file(&path, source.as_bytes())?;
        return Ok(inspect_cli_hook(cli));
    }

    let existing = if path.exists() {
        let raw = fs::read_to_string(&path)
            .map_err(|err| format!("Could not read {}: {err}", path.display()))?;
        serde_json::from_str::<Value>(&raw)
            .map_err(|err| format!("Existing {} is not valid JSON: {err}", path.display()))?
    } else {
        json!({})
    };

    backup_file_if_exists(&path)?;
    let exe = std::env::current_exe().map_err(|err| err.to_string())?;
    let exe_str = exe.to_string_lossy().to_string();
    let quoted = if exe_str.contains(' ') {
        format!("\"{exe_str}\"")
    } else {
        exe_str
    };
    let merged = merge_json_hooks(existing, cli, |ev| {
        format!("{quoted} {HOOK_MARKER} --cli {cli} --event {ev}")
    })?;
    let encoded = serde_json::to_vec_pretty(&merged)
        .map_err(|err| format!("Could not serialize config: {err}"))?;
    write_owner_only_file(&path, &encoded)?;
    Ok(inspect_cli_hook(cli))
}

pub fn uninstall_cli_hook(cli: &str) -> Result<CliHookStatus, String> {
    let path = cli_config_path(cli)?;
    if !path.exists() {
        return Ok(inspect_cli_hook(cli));
    }
    if cli == "opencode" {
        let raw = fs::read_to_string(&path).unwrap_or_default();
        if raw.contains("Managed by PulseCode Agent Island") {
            fs::remove_file(&path)
                .map_err(|err| format!("Could not remove OpenCode plugin: {err}"))?;
        }
        return Ok(inspect_cli_hook(cli));
    }

    let raw = fs::read_to_string(&path)
        .map_err(|err| format!("Could not read {}: {err}", path.display()))?;
    let existing = serde_json::from_str::<Value>(&raw)
        .map_err(|err| format!("Existing {} is not valid JSON: {err}", path.display()))?;
    backup_file_if_exists(&path)?;
    let updated = remove_json_hooks(existing, cli)?;
    let encoded = serde_json::to_vec_pretty(&updated)
        .map_err(|err| format!("Could not serialize config: {err}"))?;
    write_owner_only_file(&path, &encoded)?;
    Ok(inspect_cli_hook(cli))
}

pub fn inspect_cli_hook(cli: &str) -> CliHookStatus {
    let name = super::hook_protocol::cli_display_name(cli).to_string();
    let capabilities = cli_capabilities(cli);
    let Ok(path) = cli_config_path(cli) else {
        return CliHookStatus {
            id: cli.to_string(),
            name,
            config_path: String::new(),
            config_exists: false,
            installed: false,
            healthy: false,
            capabilities,
            status_note: "Could not resolve config path.".to_string(),
        };
    };

    let config_exists = path.exists();
    if !config_exists {
        return CliHookStatus {
            id: cli.to_string(),
            name,
            config_path: path.to_string_lossy().to_string(),
            config_exists: false,
            installed: false,
            healthy: true,
            capabilities,
            status_note: "Not installed (opt-in).".to_string(),
        };
    }

    if cli == "opencode" {
        let raw = fs::read_to_string(&path).unwrap_or_default();
        let installed = raw.contains("Managed by PulseCode Agent Island");
        return CliHookStatus {
            id: cli.to_string(),
            name,
            config_path: path.to_string_lossy().to_string(),
            config_exists: true,
            installed,
            healthy: true,
            capabilities,
            status_note: if installed {
                "Installed (live status only).".to_string()
            } else {
                "Plugin file exists without PulseCode marker.".to_string()
            },
        };
    }

    let raw = match fs::read_to_string(&path) {
        Ok(content) => content,
        Err(err) => {
            return CliHookStatus {
                id: cli.to_string(),
                name,
                config_path: path.to_string_lossy().to_string(),
                config_exists: true,
                installed: false,
                healthy: false,
                capabilities,
                status_note: format!("Unreadable config: {err}"),
            }
        }
    };

    let parsed: Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(err) => {
            return CliHookStatus {
                id: cli.to_string(),
                name,
                config_path: path.to_string_lossy().to_string(),
                config_exists: true,
                installed: false,
                healthy: false,
                capabilities,
                status_note: format!("Invalid JSON: {err}"),
            }
        }
    };

    let installed = parsed
        .get("hooks")
        .and_then(Value::as_object)
        .map(|obj| {
            obj.values().any(|arr| {
                arr.as_array()
                    .map(|items| items.iter().any(|item| entry_has_pulsecode_hook(item, cli)))
                    .unwrap_or(false)
            })
        })
        .unwrap_or(false);

    let status_note = if installed {
        if capabilities.supports_blocking_approvals {
            "Installed (blocking approvals + live status).".to_string()
        } else {
            "Installed (live status & completion only).".to_string()
        }
    } else {
        "Not installed (existing config preserved).".to_string()
    };

    CliHookStatus {
        id: cli.to_string(),
        name,
        config_path: path.to_string_lossy().to_string(),
        config_exists: true,
        installed,
        healthy: true,
        capabilities,
        status_note,
    }
}

pub fn run_hook_doctor(server_status: HookServerStatus) -> HookDoctorReport {
    let exe = std::env::current_exe().ok();
    let bridge_available = exe.as_ref().map(|p| p.exists()).unwrap_or(false);
    let bridge_executable = exe
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    #[cfg(windows)]
    let wsl_interop_note = Some(detect_wsl_interop_note());
    #[cfg(not(windows))]
    let wsl_interop_note = None;

    let clis = ["claude", "codex", "opencode", "gemini"]
        .into_iter()
        .map(inspect_cli_hook)
        .collect();

    HookDoctorReport {
        bridge_executable,
        bridge_available,
        wsl_interop_note,
        server: server_status,
        clis,
    }
}

#[cfg(windows)]
fn detect_wsl_interop_note() -> String {
    let wsl_path = Path::new(r"C:\Windows\System32\wsl.exe");
    if wsl_path.exists() {
        "WSL2 interop ready: WSL hooks can invoke the Windows PulseCode executable over loopback 127.0.0.1.".to_string()
    } else {
        "WSL not detected on this system.".to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merges_and_removes_claude_hooks_while_preserving_user_hooks() {
        let existing = json!({
            "theme": "dark",
            "hooks": {
                "PreToolUse": [
                    {
                        "matcher": "Bash",
                        "hooks": [{ "type": "command", "command": "echo user-hook" }]
                    }
                ]
            }
        });

        let merged = merge_json_hooks(existing, "claude", |ev| {
            format!("/app/PulseCode hook-bridge --cli claude --event {ev}")
        })
        .unwrap();
        assert_eq!(merged["theme"], "dark");
        let pre = merged["hooks"]["PreToolUse"].as_array().unwrap();
        assert_eq!(pre.len(), 2);
        assert_eq!(pre[0]["hooks"][0]["command"], "echo user-hook");
        assert!(
            merged["hooks"]["PermissionRequest"]
                .as_array()
                .unwrap()
                .len()
                == 1
        );

        // Reinstall is idempotent.
        let merged_again = merge_json_hooks(merged, "claude", |ev| {
            format!("/app/PulseCode hook-bridge --cli claude --event {ev}")
        })
        .unwrap();
        assert_eq!(
            merged_again["hooks"]["PreToolUse"]
                .as_array()
                .unwrap()
                .len(),
            2
        );

        // Uninstall removes only PulseCode hooks and keeps user hook intact.
        let removed = remove_json_hooks(merged_again, "claude").unwrap();
        assert_eq!(removed["theme"], "dark");
        let pre_after = removed["hooks"]["PreToolUse"].as_array().unwrap();
        assert_eq!(pre_after.len(), 1);
        assert_eq!(pre_after[0]["hooks"][0]["command"], "echo user-hook");
        assert!(removed["hooks"].get("PermissionRequest").is_none());
    }

    #[test]
    fn refuses_to_overwrite_non_object_hooks_field() {
        let broken = json!({ "hooks": "invalid" });
        assert!(merge_json_hooks(broken, "claude", |_| "cmd".into()).is_err());
    }
}
