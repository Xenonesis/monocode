use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub const HOOK_MAX_REQUEST_BYTES: usize = 256 * 1024;
pub const HOOK_DEFAULT_BLOCK_TIMEOUT_SECS: u64 = 300;
pub const HOOK_MAX_BLOCK_TIMEOUT_SECS: u64 = 600;
pub const HOOK_STATE_FILE_NAME: &str = "island-hook.json";
#[cfg(any(unix, test))]
pub const HOOK_SOCKET_FILE_NAME: &str = "island-hook.sock";
pub const HOOK_TOOL_PREVIEW_MAX_CHARS: usize = 400;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HookServerStateFile {
    pub transport: String,
    pub endpoint: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub port: Option<u16>,
    pub token: String,
    pub pid: u32,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum HookEventKind {
    SessionStart,
    ToolStart,
    ToolEnd,
    PermissionRequest,
    QuestionRequest,
    TurnComplete,
    SessionEnd,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HookQuestionOption {
    pub id: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HookQuestionField {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub header: Option<String>,
    pub prompt: String,
    #[serde(default)]
    pub multi_select: bool,
    #[serde(default)]
    pub allow_custom: bool,
    #[serde(default)]
    pub options: Vec<HookQuestionOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HookEventPayload {
    pub event: HookEventKind,
    pub cli: String,
    pub external_session_id: String,
    #[serde(default)]
    pub cwd: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_preview: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub request_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub questions: Option<Vec<HookQuestionField>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pid: Option<u32>,
    #[serde(default)]
    pub blocking: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timestamp: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HookRequestEnvelope {
    pub token: String,
    #[serde(default)]
    pub timeout_secs: Option<u64>,
    pub event: HookEventPayload,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HookDecisionResponse {
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub decision: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub skip: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fallback: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl HookDecisionResponse {
    pub fn ok_ack() -> Self {
        Self {
            ok: true,
            decision: None,
            reason: None,
            skip: None,
            fallback: None,
            error: None,
        }
    }

    pub fn fallback() -> Self {
        Self {
            ok: true,
            decision: None,
            reason: None,
            skip: None,
            fallback: Some(true),
            error: None,
        }
    }

    pub fn error(message: impl Into<String>) -> Self {
        Self {
            ok: false,
            decision: None,
            reason: None,
            skip: None,
            fallback: None,
            error: Some(message.into()),
        }
    }
}

pub fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn generate_bearer_token() -> String {
    let a = Uuid::new_v4();
    let b = Uuid::new_v4();
    format!("{}{}", a.simple(), b.simple())
}

pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn truncate_preview(input: &str, max_chars: usize) -> String {
    let trimmed = input.trim();
    let mut chars = trimmed.chars();
    let out: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        format!("{out}…")
    } else {
        out
    }
}

pub fn pulsecode_home_dir() -> Result<PathBuf, String> {
    if let Ok(custom) = std::env::var("PULSECODE_HOOK_STATE_DIR") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            return Ok(PathBuf::from(trimmed));
        }
    }
    #[cfg(windows)]
    let base = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from);
    #[cfg(not(windows))]
    let base = std::env::var_os("HOME").map(PathBuf::from);
    base.map(|dir| dir.join(".pulsecode"))
        .ok_or_else(|| "Could not determine user home directory.".to_string())
}

pub fn default_state_file_path() -> Result<PathBuf, String> {
    if let Ok(override_path) = std::env::var("PULSECODE_HOOK_STATE_FILE") {
        let trimmed = override_path.trim();
        if !trimmed.is_empty() {
            return Ok(PathBuf::from(trimmed));
        }
    }
    Ok(pulsecode_home_dir()?.join(HOOK_STATE_FILE_NAME))
}

#[cfg(any(unix, test))]
pub fn default_socket_path() -> Result<PathBuf, String> {
    Ok(pulsecode_home_dir()?.join(HOOK_SOCKET_FILE_NAME))
}

pub fn write_owner_only_file(path: &Path, contents: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "Target file has no parent directory.".to_string())?;
    fs::create_dir_all(parent).map_err(|err| format!("Could not create directory: {err}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
    }

    let tmp_name = format!(
        ".{}.{}.tmp",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("pulsecode"),
        Uuid::new_v4().simple()
    );
    let tmp_path = parent.join(tmp_name);

    {
        use std::io::Write;
        let mut opts = fs::OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut file = opts
            .open(&tmp_path)
            .map_err(|err| format!("Could not open temp file: {err}"))?;
        file.write_all(contents)
            .map_err(|err| format!("Could not write temp file: {err}"))?;
        file.sync_all()
            .map_err(|err| format!("Could not flush temp file: {err}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = file.set_permissions(fs::Permissions::from_mode(0o600));
        }
    }

    if let Err(err) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Could not replace target file: {err}"));
    }
    Ok(())
}

pub fn project_name_from_cwd(cwd: &str) -> String {
    Path::new(cwd)
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("External CLI")
        .to_string()
}

pub fn cli_display_name(cli: &str) -> &'static str {
    match cli.to_ascii_lowercase().as_str() {
        "claude" | "claude-code" => "Claude Code",
        "codex" | "codex-cli" => "Codex CLI",
        "opencode" => "OpenCode",
        "gemini" | "gemini-cli" => "Gemini CLI",
        _ => "External CLI",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_64_char_hex_bearer_token_and_compares_constant_time() {
        let t1 = generate_bearer_token();
        let t2 = generate_bearer_token();
        assert_eq!(t1.len(), 64);
        assert!(t1.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(t1, t2);
        assert!(constant_time_eq(t1.as_bytes(), t1.as_bytes()));
        assert!(!constant_time_eq(t1.as_bytes(), t2.as_bytes()));
        assert!(!constant_time_eq(b"short", b"longer"));
    }

    #[test]
    fn truncates_tool_preview_safely_on_char_boundary() {
        let s = "é".repeat(450);
        let out = truncate_preview(&s, HOOK_TOOL_PREVIEW_MAX_CHARS);
        assert_eq!(out.chars().count(), HOOK_TOOL_PREVIEW_MAX_CHARS + 1);
        assert!(out.ends_with('…'));
        assert_eq!(truncate_preview("  ls -la  ", 20), "ls -la");
    }

    #[test]
    fn rejects_unknown_fields_in_request_envelope() {
        let bad = r#"{"token":"abc","extra":1,"event":{"event":"session_start","cli":"claude","externalSessionId":"s1"}}"#;
        assert!(serde_json::from_str::<HookRequestEnvelope>(bad).is_err());
    }
}
