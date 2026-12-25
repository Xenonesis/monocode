pub mod display_controller;
pub mod hook_adapters;
pub mod hook_bridge;
pub mod hook_protocol;
pub mod hook_server;
pub mod monitor;

#[cfg(target_os = "macos")]
#[path = "platform_macos.rs"]
mod platform;
#[cfg(target_os = "windows")]
#[path = "platform_windows.rs"]
mod platform;
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
#[path = "platform_other.rs"]
mod platform;

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, EventTarget, Manager, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};
use tokio::sync::oneshot;

use crate::window::AGENT_ISLAND_LABEL;
use display_controller::{DisplayController, DisplayLevel, IslandMode};
use hook_adapters::{CliHookStatus, HookDoctorReport};
use hook_server::{HookServer, HookServerStatus};
use monitor::IslandDisplayInfo;

pub const EVENT_STATE: &str = "agent_island_state";
pub const EVENT_ACTION: &str = "agent_island_action";
pub const EVENT_DELIVERY: &str = "agent_island_delivery";
pub const EVENT_DISPLAY_CHANGED: &str = "agent_island_display_changed";
pub const EVENT_LEVEL_CHANGED: &str = "agent_island_level_changed";
pub const EVENT_QUICK_PROMPT: &str = "agent_island_quick_prompt";

const INITIAL_LOGICAL_WIDTH: f64 = 420.0;
const INITIAL_LOGICAL_HEIGHT: f64 = 48.0;
const ACTION_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_QUICK_ATTACHMENTS: usize = 20;
const MAX_QUICK_PROMPT_BYTES: usize = 256 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandDiffStats {
    pub added: u32,
    pub removed: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandSessionItem {
    pub id: String,
    pub source: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub window_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tab_id: Option<String>,
    pub project_name: String,
    pub cwd: String,
    pub title: String,
    pub harness: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mascot_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mascot_color: Option<String>,
    pub phase: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_tool_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub diff_stats: Option<IslandDiffStats>,
    #[serde(default)]
    pub subagent_count: u32,
    pub updated_at: u64,
    #[serde(default)]
    pub is_focused_in_workspace: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub external_session_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub terminal_pid: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub supports_blocking_approvals: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandQuestionOption {
    pub id: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandQuestionField {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub header: Option<String>,
    pub prompt: String,
    #[serde(default)]
    pub multi_select: bool,
    #[serde(default)]
    pub allow_custom: bool,
    #[serde(default)]
    pub options: Vec<IslandQuestionOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandAttentionItem {
    pub id: String,
    pub priority: String,
    pub title: String,
    pub subtitle: String,
    pub project_label: String,
    pub timestamp: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub window_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tab_id: Option<String>,
    pub cwd: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub request_id: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_preview: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub questions: Option<Vec<IslandQuestionField>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repo: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pr_number: Option<u64>,
    #[serde(default)]
    pub is_focused_in_workspace: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub external_session_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hook_request_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cli: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandUsageSummary {
    pub provider: String,
    pub label: String,
    pub used_percent: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reset_at: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandRecentProject {
    pub cwd: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_harness: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandWorkspaceSnapshot {
    #[serde(default)]
    pub window_label: String,
    #[serde(default)]
    pub window_focused: bool,
    #[serde(default)]
    pub sessions: Vec<IslandSessionItem>,
    #[serde(default)]
    pub attention_queue: Vec<IslandAttentionItem>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub usage_summary: Option<IslandUsageSummary>,
    #[serde(default)]
    pub recent_projects: Vec<IslandRecentProject>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_session_id: Option<String>,
    #[serde(default)]
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandSnapshot {
    pub sessions: Vec<IslandSessionItem>,
    pub attention_queue: Vec<IslandAttentionItem>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub usage_summary: Option<IslandUsageSummary>,
    pub recent_projects: Vec<IslandRecentProject>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_session_id: Option<String>,
    pub display_level: DisplayLevel,
    pub mode: IslandMode,
    pub enabled: bool,
    pub healthy: bool,
    pub silenced: bool,
    pub is_wayland: bool,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandDeliveryState {
    pub enabled: bool,
    pub healthy: bool,
    pub silenced: bool,
    pub active_and_unsilenced: bool,
    pub is_wayland: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandActionEnvelope {
    pub action_id: String,
    pub action: IslandAction,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum IslandAction {
    #[serde(rename_all = "camelCase")]
    RespondApproval {
        window_label: Option<String>,
        session_id: String,
        request_id: i64,
        decision: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        feedback: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    AnswerQuestion {
        window_label: Option<String>,
        session_id: String,
        request_id: i64,
        reply: serde_json::Value,
    },
    #[serde(rename_all = "camelCase")]
    FocusSession {
        window_label: Option<String>,
        session_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        tab_id: Option<String>,
        cwd: String,
    },
    #[serde(rename_all = "camelCase")]
    FocusCiPr {
        window_label: Option<String>,
        cwd: String,
        repo: String,
        number: u64,
    },
    #[serde(rename_all = "camelCase")]
    DismissAttention {
        window_label: Option<String>,
        id: String,
    },
    #[serde(rename_all = "camelCase")]
    AttachFiles {
        window_label: Option<String>,
        session_id: String,
        paths: Vec<String>,
    },
    #[serde(rename_all = "camelCase")]
    QuickLaunch {
        window_label: Option<String>,
        prompt: String,
        cwd: String,
        harness: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        model: Option<String>,
        #[serde(default)]
        draft: bool,
        #[serde(default)]
        attachment_paths: Vec<String>,
        #[serde(default)]
        reveal: bool,
    },
    #[serde(rename_all = "camelCase")]
    ExternalRespondApproval {
        external_session_id: String,
        hook_request_id: String,
        decision: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reason: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    ExternalFocusTerminal {
        external_session_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pid: Option<u32>,
        cwd: String,
    },
    #[serde(rename_all = "camelCase")]
    ExternalOpenInPulseCode {
        external_session_id: String,
        harness: String,
        cwd: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandDropFileInfo {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub is_dir: bool,
}

impl IslandAction {
    fn target_window_label(&self) -> Option<&str> {
        match self {
            Self::RespondApproval { window_label, .. }
            | Self::AnswerQuestion { window_label, .. }
            | Self::FocusSession { window_label, .. }
            | Self::FocusCiPr { window_label, .. }
            | Self::DismissAttention { window_label, .. }
            | Self::AttachFiles { window_label, .. }
            | Self::QuickLaunch { window_label, .. } => window_label.as_deref(),
            Self::ExternalRespondApproval { .. }
            | Self::ExternalFocusTerminal { .. }
            | Self::ExternalOpenInPulseCode { .. } => None,
        }
    }
}

#[derive(Default)]
struct HubInner {
    workspaces: HashMap<String, IslandWorkspaceSnapshot>,
    display_controller: DisplayController,
    enabled: bool,
    healthy: bool,
    focusable: bool,
    display_target: String,
    logical_width: f64,
    logical_height: f64,
    dismissed_attention_ids: HashMap<String, u64>,
    pending_quick_launches: Vec<IslandActionEnvelope>,
    last_counter: u64,
}

impl HubInner {
    fn new() -> Self {
        Self {
            enabled: !platform::is_wayland(),
            healthy: false,
            display_target: "primary".to_string(),
            logical_width: INITIAL_LOGICAL_WIDTH,
            logical_height: INITIAL_LOGICAL_HEIGHT,
            ..Self::default()
        }
    }

    fn build_snapshot(&self, now: Instant) -> IslandSnapshot {
        let mut sessions = Vec::new();
        let mut attention_queue = Vec::new();
        let mut recent_projects: Vec<IslandRecentProject> = Vec::new();
        let mut seen_projects = std::collections::HashSet::new();
        let mut usage_summary: Option<IslandUsageSummary> = None;
        let mut active_session_id: Option<String> = None;
        let mut active_updated_at: u64 = 0;
        let mut latest_updated_at: u64 = 0;

        for (label, ws) in &self.workspaces {
            latest_updated_at = latest_updated_at.max(ws.updated_at);
            if ws.window_focused || ws.updated_at >= active_updated_at {
                if let Some(ref active_id) = ws.active_session_id {
                    if ws.window_focused || active_session_id.is_none() {
                        active_session_id = Some(active_id.clone());
                        active_updated_at = ws.updated_at;
                    }
                }
            }
            if usage_summary.is_none() {
                usage_summary = ws.usage_summary.clone();
            } else if ws.window_focused && ws.usage_summary.is_some() {
                usage_summary = ws.usage_summary.clone();
            }
            for project in &ws.recent_projects {
                if seen_projects.insert(project.cwd.clone()) {
                    recent_projects.push(project.clone());
                }
            }
            for mut session in ws.sessions.clone() {
                session.window_label = Some(label.clone());
                sessions.push(session);
            }
            for mut item in ws.attention_queue.clone() {
                if self.dismissed_attention_ids.contains_key(&item.id) {
                    continue;
                }
                item.window_label = Some(label.clone());
                attention_queue.push(item);
            }
        }

        sessions.sort_by(|a, b| {
            phase_rank(&a.phase)
                .cmp(&phase_rank(&b.phase))
                .then_with(|| b.updated_at.cmp(&a.updated_at))
        });
        attention_queue.sort_by(|a, b| {
            priority_rank(&a.priority)
                .cmp(&priority_rank(&b.priority))
                .then_with(|| b.timestamp.cmp(&a.timestamp))
        });

        IslandSnapshot {
            sessions,
            attention_queue,
            usage_summary,
            recent_projects,
            active_session_id,
            display_level: self.display_controller.current_level(),
            mode: self.display_controller.mode(),
            enabled: self.enabled,
            healthy: self.healthy,
            silenced: self.display_controller.is_silenced(now),
            is_wayland: platform::is_wayland(),
            updated_at: latest_updated_at,
        }
    }

    fn delivery_state(&self, now: Instant) -> IslandDeliveryState {
        let silenced = self.display_controller.is_silenced(now);
        IslandDeliveryState {
            enabled: self.enabled,
            healthy: self.healthy,
            silenced,
            active_and_unsilenced: self.enabled && self.healthy && !silenced,
            is_wayland: platform::is_wayland(),
        }
    }
}

fn phase_rank(phase: &str) -> u8 {
    match phase {
        "waiting_approval" => 0,
        "waiting_question" => 1,
        "error" => 2,
        "running" => 3,
        "completed" => 4,
        _ => 5,
    }
}

fn priority_rank(priority: &str) -> u8 {
    match priority {
        "awaiting_approval" => 0,
        "awaiting_question" => 1,
        "ci_failed" => 2,
        "completed_unread" => 3,
        _ => 4,
    }
}

pub struct AgentIslandState {
    inner: Mutex<HubInner>,
    pending_acks: Mutex<HashMap<String, oneshot::Sender<Result<(), String>>>>,
    quick_prompt_shortcut: Mutex<Option<Shortcut>>,
    hook_server: Mutex<Option<Arc<HookServer>>>,
    hook_error: Mutex<Option<String>>,
}

impl Default for AgentIslandState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(HubInner::new()),
            pending_acks: Mutex::new(HashMap::new()),
            quick_prompt_shortcut: Mutex::new(None),
            hook_server: Mutex::new(None),
            hook_error: Mutex::new(None),
        }
    }
}

pub fn shutdown(app: &AppHandle) {
    if let Some(state) = app.try_state::<AgentIslandState>() {
        if let Ok(mut guard) = state.hook_server.lock() {
            if let Some(server) = guard.take() {
                server.shutdown();
            }
        }
    }
}

pub fn active_shortcut(app: &AppHandle) -> Option<Shortcut> {
    let state = app.try_state::<AgentIslandState>()?;
    let guard = state.quick_prompt_shortcut.lock().ok()?;
    *guard
}

pub fn matches_shortcut(app: &AppHandle, shortcut: &Shortcut) -> bool {
    active_shortcut(app).as_ref() == Some(shortcut)
}

pub fn on_shortcut_pressed(app: &AppHandle) {
    let Some(state) = app.try_state::<AgentIslandState>() else {
        return;
    };
    if let Err(err) = open_quick_prompt(app, &state) {
        eprintln!("agent_island: failed to open quick prompt: {err}");
    }
}

fn open_quick_prompt(app: &AppHandle, state: &AgentIslandState) -> Result<(), String> {
    if let Ok(mut guard) = state.inner.lock() {
        guard.enabled = true;
        guard.focusable = true;
        let _ = guard.display_controller.set_silenced(false, Instant::now());
        let _ = guard.display_controller.force_show();
    }
    ensure_window(app, state)?;
    if let Some(window) = app.get_webview_window(AGENT_ISLAND_LABEL) {
        platform::set_ignore_cursor(&window, false, true);
        platform::set_focusable(&window, true);
    }
    emit_delivery(app, state);
    emit_state(app, state);
    let _ = app.emit_to(
        EventTarget::webview_window(AGENT_ISLAND_LABEL),
        EVENT_QUICK_PROMPT,
        (),
    );
    Ok(())
}

static PEEK_GENERATION: OnceLock<std::sync::atomic::AtomicU64> = OnceLock::new();

fn peek_gen() -> &'static std::sync::atomic::AtomicU64 {
    PEEK_GENERATION.get_or_init(|| std::sync::atomic::AtomicU64::new(0))
}

pub fn init(app: &AppHandle) {
    app.manage(AgentIslandState::default());
    // Start the authenticated local hook server for optional external CLI adapters.
    let hook_app = app.clone();
    match HookServer::start_default(Arc::new(move |is_blocking, is_completed| {
        let Some(state) = hook_app.try_state::<AgentIslandState>() else {
            return;
        };
        let (level_change, peek_delay) = {
            let Ok(mut guard) = state.inner.lock() else {
                return;
            };
            let now = Instant::now();
            if is_blocking {
                guard.display_controller.on_alert(true, now)
            } else if is_completed {
                guard.display_controller.on_alert(false, now)
            } else {
                (None, None)
            }
        };
        if let Some(level) = level_change {
            emit_level(&hook_app, level);
            emit_delivery(&hook_app, &state);
        }
        if let Some(delay) = peek_delay {
            schedule_peek_expiry(hook_app.clone(), delay);
        }
        emit_state(&hook_app, &state);
    })) {
        Ok(server) => {
            if let Some(state) = app.try_state::<AgentIslandState>() {
                if let Ok(mut guard) = state.hook_server.lock() {
                    *guard = Some(server);
                }
            }
        }
        Err(err) => {
            if let Some(state) = app.try_state::<AgentIslandState>() {
                if let Ok(mut guard) = state.hook_error.lock() {
                    *guard = Some(err.clone());
                }
            }
            eprintln!("agent_island: failed to start hook server: {err}");
        }
    }
    // Defer creation so the main workspace paints first. On Wayland default is off.
    if !platform::is_wayland() {
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(400));
            let state = handle.state::<AgentIslandState>();
            let enabled = state.inner.lock().map(|g| g.enabled).unwrap_or(false);
            if enabled {
                if let Err(err) = ensure_window(&handle, &state) {
                    eprintln!("agent_island: failed to initialize window: {err}");
                }
            }
        });
    }
}

fn ensure_window(app: &AppHandle, state: &AgentIslandState) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(AGENT_ISLAND_LABEL) {
        let focusable = if let Ok(mut guard) = state.inner.lock() {
            guard.healthy = true;
            guard.focusable
        } else {
            false
        };
        reposition_window(app, state, &window);
        platform::show_no_activate(&window, focusable);
        emit_delivery(app, state);
        return Ok(());
    }

    let (tx, rx) = std::sync::mpsc::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let result = (|| -> Result<(), String> {
            let state = handle.state::<AgentIslandState>();
            let (width, height, target) = {
                let guard = state.inner.lock().map_err(|_| "island lock poisoned")?;
                (
                    guard.logical_width,
                    guard.logical_height,
                    guard.display_target.clone(),
                )
            };
            let window = WebviewWindowBuilder::new(
                &handle,
                AGENT_ISLAND_LABEL,
                WebviewUrl::App("agent-island.html".into()),
            )
            .title("PulseCode Agent Island")
            .transparent(true)
            .decorations(false)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .visible(false)
            .focused(false)
            .inner_size(width, height)
            .build()
            .map_err(|err| err.to_string())?;

            platform::apply_non_activating(&window);
            platform::set_ignore_cursor(&window, true, false);
            let _ = platform::watch_display_changes(&window);

            let displays = monitor::list_displays(&handle);
            let cursor = platform::cursor_position();
            if let Some(geom) = monitor::select_monitor_geometry(&displays, &target, cursor) {
                let (x, y, w, h) = monitor::island_rect_on_monitor(&geom, width, height);
                let _ = platform::sync_bounds_and_notify(&handle, &window, x, y, w, h);
            }

            platform::show_no_activate(&window, false);
            Ok(())
        })();
        let _ = tx.send(result);
    })
    .map_err(|err| err.to_string())?;

    let outcome = rx
        .recv_timeout(Duration::from_secs(10))
        .map_err(|_| "Timed out creating Agent Island window".to_string())?;

    if let Ok(mut guard) = state.inner.lock() {
        guard.healthy = outcome.is_ok();
    }
    emit_delivery(app, state);
    emit_state(app, state);
    outcome
}

fn reposition_window(app: &AppHandle, state: &AgentIslandState, window: &WebviewWindow) {
    let Ok((width, height, target)) = state
        .inner
        .lock()
        .map(|g| (g.logical_width, g.logical_height, g.display_target.clone()))
    else {
        return;
    };
    let displays = monitor::list_displays(app);
    let cursor = platform::cursor_position();
    if let Some(geom) = monitor::select_monitor_geometry(&displays, &target, cursor) {
        let (x, y, w, h) = monitor::island_rect_on_monitor(&geom, width, height);
        let _ = platform::sync_bounds_and_notify(app, window, x, y, w, h);
    }
}

fn emit_state(app: &AppHandle, state: &AgentIslandState) {
    let external = state
        .hook_server
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .map(|srv| srv.snapshot_records());
    let Ok(guard) = state.inner.lock() else {
        return;
    };
    let mut snapshot = guard.build_snapshot(Instant::now());
    let dismissed = guard.dismissed_attention_ids.clone();
    drop(guard);
    if let Some((ext_sessions, ext_attentions)) = external {
        merge_external_records(&mut snapshot, ext_sessions, ext_attentions, &dismissed);
    }
    let _ = app.emit_to(
        EventTarget::webview_window(AGENT_ISLAND_LABEL),
        EVENT_STATE,
        snapshot,
    );
}

fn merge_external_records(
    snapshot: &mut IslandSnapshot,
    ext_sessions: Vec<hook_server::ExternalSessionRecord>,
    ext_attentions: Vec<hook_server::ExternalAttentionRecord>,
    dismissed: &HashMap<String, u64>,
) {
    for rec in ext_sessions {
        snapshot.updated_at = snapshot.updated_at.max(rec.updated_at);
        snapshot.sessions.push(IslandSessionItem {
            id: format!("ext:{}", rec.external_session_id),
            source: "external".to_string(),
            window_label: None,
            tab_id: None,
            project_name: hook_protocol::project_name_from_cwd(&rec.cwd),
            cwd: rec.cwd,
            title: rec.title,
            harness: rec.cli,
            mascot_name: None,
            mascot_color: None,
            phase: rec.phase,
            active_tool_label: rec.active_tool_label,
            diff_stats: None,
            subagent_count: 0,
            updated_at: rec.updated_at,
            is_focused_in_workspace: false,
            external_session_id: Some(rec.external_session_id),
            terminal_pid: rec.terminal_pid,
            supports_blocking_approvals: Some(rec.supports_blocking_approvals),
        });
    }
    for att in ext_attentions {
        if dismissed.contains_key(&att.id) {
            continue;
        }
        snapshot.updated_at = snapshot.updated_at.max(att.timestamp);
        let questions = att.questions.map(|qs| {
            qs.into_iter()
                .map(|q| IslandQuestionField {
                    id: q.id,
                    header: q.header,
                    prompt: q.prompt,
                    multi_select: q.multi_select,
                    allow_custom: q.allow_custom,
                    options: q
                        .options
                        .into_iter()
                        .map(|o| IslandQuestionOption {
                            id: o.id,
                            label: o.label,
                            description: o.description,
                        })
                        .collect(),
                })
                .collect()
        });
        snapshot.attention_queue.push(IslandAttentionItem {
            id: att.id,
            priority: att.priority,
            title: att.title,
            subtitle: att.subtitle,
            project_label: att.project_label,
            timestamp: att.timestamp,
            window_label: None,
            session_id: Some(format!("ext:{}", att.external_session_id)),
            tab_id: None,
            cwd: att.cwd,
            request_id: None,
            tool_preview: att.tool_preview,
            questions,
            repo: None,
            pr_number: None,
            is_focused_in_workspace: false,
            source: Some("external".to_string()),
            external_session_id: Some(att.external_session_id),
            hook_request_id: Some(att.hook_request_id),
            cli: Some(att.cli),
        });
    }
    snapshot.sessions.sort_by(|a, b| {
        phase_rank(&a.phase)
            .cmp(&phase_rank(&b.phase))
            .then_with(|| b.updated_at.cmp(&a.updated_at))
    });
    snapshot.attention_queue.sort_by(|a, b| {
        priority_rank(&a.priority)
            .cmp(&priority_rank(&b.priority))
            .then_with(|| b.timestamp.cmp(&a.timestamp))
    });
}

fn emit_delivery(app: &AppHandle, state: &AgentIslandState) {
    let Ok(guard) = state.inner.lock() else {
        return;
    };
    let delivery = guard.delivery_state(Instant::now());
    drop(guard);
    let _ = app.emit(EVENT_DELIVERY, delivery);
}

fn emit_level(app: &AppHandle, level: DisplayLevel) {
    let _ = app.emit_to(
        EventTarget::webview_window(AGENT_ISLAND_LABEL),
        EVENT_LEVEL_CHANGED,
        level,
    );
}

fn schedule_peek_expiry(app: AppHandle, delay: Duration) {
    let gen = peek_gen().fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(delay).await;
        if peek_gen().load(std::sync::atomic::Ordering::SeqCst) != gen {
            return;
        }
        let state = app.state::<AgentIslandState>();
        let next_level = state
            .inner
            .lock()
            .ok()
            .and_then(|mut g| g.display_controller.expire_peek(Instant::now()));
        if let Some(level) = next_level {
            emit_level(&app, level);
            emit_state(&app, &state);
        }
    });
}

pub fn window_closed(app: &AppHandle, label: &str) {
    if label == AGENT_ISLAND_LABEL {
        if let Some(state) = app.try_state::<AgentIslandState>() {
            if let Ok(mut guard) = state.inner.lock() {
                guard.healthy = false;
            }
            emit_delivery(app, &state);
        }
        return;
    }
    let Some(state) = app.try_state::<AgentIslandState>() else {
        return;
    };
    let removed = state
        .inner
        .lock()
        .ok()
        .map(|mut guard| guard.workspaces.remove(label).is_some())
        .unwrap_or(false);
    if removed {
        emit_state(app, &state);
    }
}

pub fn toggle_visible_from_tray(app: &AppHandle) {
    let Some(state) = app.try_state::<AgentIslandState>() else {
        return;
    };
    let current = state.inner.lock().map(|g| g.enabled).unwrap_or(false);
    let next = !current;
    let handle = app.clone();
    std::thread::spawn(move || {
        let state = handle.state::<AgentIslandState>();
        let _ = apply_enabled(&handle, &state, next);
    });
}

fn apply_enabled(app: &AppHandle, state: &AgentIslandState, enabled: bool) -> Result<(), String> {
    if let Ok(mut guard) = state.inner.lock() {
        guard.enabled = enabled;
        if enabled {
            let _ = guard.display_controller.force_show();
        }
    }
    if enabled {
        ensure_window(app, state)?;
    } else if let Some(window) = app.get_webview_window(AGENT_ISLAND_LABEL) {
        let _ = window.hide();
    }
    emit_delivery(app, state);
    emit_state(app, state);
    Ok(())
}

#[tauri::command]
pub fn agent_island_sync_workspace(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AgentIslandState>,
    mut snapshot: IslandWorkspaceSnapshot,
) {
    let label = window.label().to_string();
    if !crate::window::is_workspace_window(&label) {
        return;
    }
    snapshot.window_label = label.clone();

    let (level_change, peek_delay) = {
        let Ok(mut guard) = state.inner.lock() else {
            return;
        };
        let prev_blocking = guard
            .workspaces
            .get(&label)
            .map(|ws| {
                ws.attention_queue.iter().any(|item| {
                    !item.is_focused_in_workspace
                        && (item.priority == "awaiting_approval"
                            || item.priority == "awaiting_question")
                })
            })
            .unwrap_or(false);
        let prev_completed = guard
            .workspaces
            .get(&label)
            .map(|ws| {
                ws.attention_queue
                    .iter()
                    .filter(|item| item.priority == "completed_unread")
                    .count()
            })
            .unwrap_or(0);

        let now_blocking = snapshot.attention_queue.iter().any(|item| {
            !guard.dismissed_attention_ids.contains_key(&item.id)
                && !item.is_focused_in_workspace
                && (item.priority == "awaiting_approval" || item.priority == "awaiting_question")
        });
        let now_completed = snapshot
            .attention_queue
            .iter()
            .filter(|item| {
                !guard.dismissed_attention_ids.contains_key(&item.id)
                    && item.priority == "completed_unread"
            })
            .count();

        guard.workspaces.insert(label, snapshot);

        let any_active = guard.workspaces.values().any(|ws| {
            ws.sessions.iter().any(|s| {
                matches!(
                    s.phase.as_str(),
                    "running" | "waiting_approval" | "waiting_question"
                )
            })
        });
        let now = Instant::now();
        if now_blocking && !prev_blocking {
            guard.display_controller.on_alert(true, now)
        } else if now_completed > prev_completed {
            guard.display_controller.on_alert(false, now)
        } else {
            (
                guard
                    .display_controller
                    .reconcile(now_blocking, any_active, now),
                None,
            )
        }
    };

    if let Some(level) = level_change {
        emit_level(&app, level);
        emit_delivery(&app, &state);
    }
    if let Some(delay) = peek_delay {
        schedule_peek_expiry(app.clone(), delay);
    }
    let queued_launches: Vec<IslandActionEnvelope> = state
        .inner
        .lock()
        .ok()
        .map(|mut guard| {
            let mut ready = Vec::new();
            let mut remaining = Vec::new();
            for env in guard.pending_quick_launches.drain(..) {
                let target = env.action.target_window_label();
                if target.is_none() || target == Some(window.label()) {
                    ready.push(env);
                } else {
                    remaining.push(env);
                }
            }
            guard.pending_quick_launches = remaining;
            ready
        })
        .unwrap_or_default();
    for env in queued_launches {
        let _ = app.emit_to(
            EventTarget::webview_window(window.label()),
            EVENT_ACTION,
            env,
        );
    }
    emit_state(&app, &state);
}

#[tauri::command]
pub fn agent_island_get_state(
    state: State<'_, AgentIslandState>,
) -> Result<IslandSnapshot, String> {
    let external = state
        .hook_server
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .map(|srv| srv.snapshot_records());
    let guard = state.inner.lock().map_err(|_| "island lock poisoned")?;
    let mut snapshot = guard.build_snapshot(Instant::now());
    let dismissed = guard.dismissed_attention_ids.clone();
    drop(guard);
    if let Some((ext_sessions, ext_attentions)) = external {
        merge_external_records(&mut snapshot, ext_sessions, ext_attentions, &dismissed);
    }
    Ok(snapshot)
}

#[tauri::command]
pub fn agent_island_get_delivery_state(
    state: State<'_, AgentIslandState>,
) -> Result<IslandDeliveryState, String> {
    let guard = state.inner.lock().map_err(|_| "island lock poisoned")?;
    Ok(guard.delivery_state(Instant::now()))
}

#[tauri::command]
pub async fn agent_island_dispatch(
    app: AppHandle,
    state: State<'_, AgentIslandState>,
    action: IslandAction,
) -> Result<(), String> {
    if let IslandAction::ExternalRespondApproval {
        ref external_session_id,
        ref hook_request_id,
        ref decision,
        ref reason,
    } = action
    {
        let server = state
            .hook_server
            .lock()
            .map_err(|_| "hook server lock poisoned")?
            .clone()
            .ok_or_else(|| "External CLI hook server is not running.".to_string())?;
        server.respond_approval(
            external_session_id,
            hook_request_id,
            decision,
            reason.clone(),
        )?;
        emit_state(&app, &state);
        return Ok(());
    }

    if let IslandAction::ExternalFocusTerminal { pid, .. } = action {
        if platform::focus_terminal_by_pid(pid) {
            return Ok(());
        }
        return Err("Could not locate the terminal window for this CLI session.".to_string());
    }

    if let IslandAction::ExternalOpenInPulseCode {
        ref cwd,
        ref harness,
        ..
    } = action
    {
        let target = crate::window::workspace_windows(&app)
            .first()
            .map(|w| w.label().to_string());
        if let Some(label) = target {
            if let Some(window) = app.get_webview_window(&label) {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            return Ok(());
        }
        let target_window = crate::window::open_session_window(&app, true)?;
        let target_label = target_window.label().to_string();
        let _ = app.emit_to(
            EventTarget::webview_window(target_label),
            EVENT_ACTION,
            IslandActionEnvelope {
                action_id: format!("ext-open-{}", hook_protocol::now_millis()),
                action: IslandAction::QuickLaunch {
                    window_label: None,
                    prompt: String::new(),
                    cwd: cwd.clone(),
                    harness: harness.clone(),
                    model: None,
                    draft: true,
                    attachment_paths: Vec::new(),
                    reveal: true,
                },
            },
        );
        return Ok(());
    }

    if let IslandAction::DismissAttention { ref id, .. } = action {
        if id.starts_with("ext:") {
            if let Some(server) = state.hook_server.lock().ok().and_then(|g| g.clone()) {
                let _ = server.dismiss_attention(id);
            }
        }
        if let Ok(mut guard) = state.inner.lock() {
            let ts = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            guard.dismissed_attention_ids.insert(id.clone(), ts);
        }
        emit_state(&app, &state);
        return Ok(());
    }

    if let IslandAction::QuickLaunch {
        ref prompt,
        ref cwd,
        ref harness,
        ref attachment_paths,
        reveal,
        ..
    } = action
    {
        validate_quick_launch(prompt, cwd, harness, attachment_paths)?;
        let existing_target = action
            .target_window_label()
            .map(str::to_string)
            .or_else(|| {
                let guard = state.inner.lock().ok()?;
                guard
                    .workspaces
                    .iter()
                    .find(|(_, ws)| ws.window_focused)
                    .map(|(label, _)| label.clone())
                    .or_else(|| guard.workspaces.keys().next().cloned())
            })
            .or_else(|| {
                crate::window::workspace_windows(&app)
                    .first()
                    .map(|w| w.label().to_string())
            });

        if existing_target.is_none() {
            let target_window = crate::window::open_session_window(&app, reveal)?;
            let target_label = target_window.label().to_string();
            let action_id = {
                let mut guard = state.inner.lock().map_err(|_| "island lock poisoned")?;
                guard.last_counter = guard.last_counter.wrapping_add(1);
                let id = format!("island-act-{}", guard.last_counter);
                guard.pending_quick_launches.push(IslandActionEnvelope {
                    action_id: id.clone(),
                    action: with_window_label(action, target_label),
                });
                id
            };
            let _ = action_id;
            return Ok(());
        }
    }

    let target_label = action
        .target_window_label()
        .map(str::to_string)
        .or_else(|| {
            let guard = state.inner.lock().ok()?;
            guard
                .workspaces
                .iter()
                .find(|(_, ws)| ws.window_focused)
                .map(|(label, _)| label.clone())
                .or_else(|| guard.workspaces.keys().next().cloned())
        })
        .or_else(|| {
            crate::window::workspace_windows(&app)
                .first()
                .map(|w| w.label().to_string())
        })
        .ok_or_else(|| "No workspace window is open.".to_string())?;

    let should_focus_workspace = matches!(
        action,
        IslandAction::FocusSession { .. }
            | IslandAction::FocusCiPr { .. }
            | IslandAction::QuickLaunch { reveal: true, .. }
    );
    if should_focus_workspace {
        if let Some(window) = app.get_webview_window(&target_label) {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }

    let action_id = {
        let mut guard = state.inner.lock().map_err(|_| "island lock poisoned")?;
        guard.last_counter = guard.last_counter.wrapping_add(1);
        format!("island-act-{}", guard.last_counter)
    };
    let (tx, rx) = oneshot::channel();
    {
        let mut pending = state
            .pending_acks
            .lock()
            .map_err(|_| "island ack lock poisoned")?;
        pending.insert(action_id.clone(), tx);
    }

    let envelope = IslandActionEnvelope {
        action_id: action_id.clone(),
        action,
    };
    if let Err(err) = app.emit_to(
        EventTarget::webview_window(target_label),
        EVENT_ACTION,
        envelope,
    ) {
        if let Ok(mut pending) = state.pending_acks.lock() {
            pending.remove(&action_id);
        }
        return Err(err.to_string());
    }

    match tokio::time::timeout(ACTION_TIMEOUT, rx).await {
        Ok(Ok(result)) => result,
        Ok(Err(_)) => Err("Action cancelled before workspace replied.".to_string()),
        Err(_) => {
            if let Ok(mut pending) = state.pending_acks.lock() {
                pending.remove(&action_id);
            }
            Err("Workspace did not respond in time.".to_string())
        }
    }
}

#[tauri::command]
pub fn agent_island_ack_action(
    state: State<'_, AgentIslandState>,
    action_id: String,
    ok: bool,
    error: Option<String>,
) {
    let sender = state
        .pending_acks
        .lock()
        .ok()
        .and_then(|mut pending| pending.remove(&action_id));
    if let Some(tx) = sender {
        let res = if ok {
            Ok(())
        } else {
            Err(error.unwrap_or_else(|| "Action failed in workspace.".to_string()))
        };
        let _ = tx.send(res);
    }
}

#[tauri::command]
pub fn agent_island_resize(
    app: AppHandle,
    state: State<'_, AgentIslandState>,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let clamped_w = width.clamp(120.0, 620.0);
    let clamped_h = height.clamp(28.0, 560.0);
    let target = {
        let mut guard = state.inner.lock().map_err(|_| "island lock poisoned")?;
        guard.logical_width = clamped_w;
        guard.logical_height = clamped_h;
        guard.display_target.clone()
    };
    let Some(window) = app.get_webview_window(AGENT_ISLAND_LABEL) else {
        return Ok(());
    };
    let displays = monitor::list_displays(&app);
    let cursor = platform::cursor_position();
    if let Some(geom) = monitor::select_monitor_geometry(&displays, &target, cursor) {
        let (x, y, w, h) = monitor::island_rect_on_monitor(&geom, clamped_w, clamped_h);
        platform::sync_bounds_and_notify(&app, &window, x, y, w, h)?;
    }
    Ok(())
}

#[tauri::command]
pub fn agent_island_set_focusable(
    app: AppHandle,
    state: State<'_, AgentIslandState>,
    focusable: bool,
) {
    if let Ok(mut guard) = state.inner.lock() {
        guard.focusable = focusable;
    }
    if let Some(window) = app.get_webview_window(AGENT_ISLAND_LABEL) {
        platform::set_focusable(&window, focusable);
    }
}

#[tauri::command]
pub fn agent_island_set_ignore_cursor(
    app: AppHandle,
    state: State<'_, AgentIslandState>,
    ignore: bool,
) {
    let focusable = state.inner.lock().map(|g| g.focusable).unwrap_or(false);
    if let Some(window) = app.get_webview_window(AGENT_ISLAND_LABEL) {
        platform::set_ignore_cursor(&window, ignore, focusable);
    }
}

#[tauri::command]
pub fn agent_island_is_cursor_over(app: AppHandle, margin_px: Option<i32>) -> bool {
    let Some(window) = app.get_webview_window(AGENT_ISLAND_LABEL) else {
        return false;
    };
    platform::is_cursor_over_island(&window, margin_px.unwrap_or(6)).unwrap_or(false)
}

#[tauri::command]
pub fn agent_island_list_displays(app: AppHandle) -> Vec<IslandDisplayInfo> {
    monitor::list_displays(&app)
}

#[tauri::command]
pub async fn agent_island_set_enabled(app: AppHandle, enabled: bool) -> Result<(), String> {
    let state = app.state::<AgentIslandState>();
    apply_enabled(&app, &state, enabled)
}

#[tauri::command]
pub fn agent_island_set_mode(app: AppHandle, state: State<'_, AgentIslandState>, mode: IslandMode) {
    let next_level = state
        .inner
        .lock()
        .ok()
        .and_then(|mut g| g.display_controller.set_mode(mode));
    if let Some(level) = next_level {
        emit_level(&app, level);
    }
    emit_delivery(&app, &state);
    emit_state(&app, &state);
}

#[tauri::command]
pub fn agent_island_set_display_target(
    app: AppHandle,
    state: State<'_, AgentIslandState>,
    target: String,
) {
    if let Ok(mut guard) = state.inner.lock() {
        guard.display_target = if target.trim().is_empty() {
            "primary".to_string()
        } else {
            target
        };
    }
    if let Some(window) = app.get_webview_window(AGENT_ISLAND_LABEL) {
        reposition_window(&app, &state, &window);
    }
}

#[tauri::command]
pub fn agent_island_set_silenced(
    app: AppHandle,
    state: State<'_, AgentIslandState>,
    silenced: bool,
) {
    let next_level = state
        .inner
        .lock()
        .ok()
        .and_then(|mut g| g.display_controller.set_silenced(silenced, Instant::now()));
    if let Some(level) = next_level {
        emit_level(&app, level);
    }
    emit_delivery(&app, &state);
    emit_state(&app, &state);
}

#[tauri::command]
pub fn agent_island_esc(app: AppHandle, state: State<'_, AgentIslandState>) {
    let next_level = state
        .inner
        .lock()
        .ok()
        .and_then(|mut g| g.display_controller.on_esc(Instant::now()));
    if let Some(level) = next_level {
        emit_level(&app, level);
    }
    emit_delivery(&app, &state);
    emit_state(&app, &state);
}

#[tauri::command]
pub fn agent_island_cursor_enter(app: AppHandle, state: State<'_, AgentIslandState>) {
    let next_level = state
        .inner
        .lock()
        .ok()
        .and_then(|mut g| g.display_controller.on_cursor_enter(Instant::now()));
    if let Some(level) = next_level {
        emit_level(&app, level);
        emit_state(&app, &state);
    }
}

fn validate_quick_launch(
    prompt: &str,
    cwd: &str,
    harness: &str,
    attachment_paths: &[String],
) -> Result<(), String> {
    if prompt.trim().is_empty() && attachment_paths.is_empty() {
        return Err("Write a prompt or attach a file first.".into());
    }
    if prompt.len() > MAX_QUICK_PROMPT_BYTES {
        return Err("That prompt is too long for Quick Prompt.".into());
    }
    if cwd.trim().is_empty() {
        return Err("Pick a project first.".into());
    }
    if attachment_paths.len() > MAX_QUICK_ATTACHMENTS {
        return Err(format!(
            "You can attach up to {MAX_QUICK_ATTACHMENTS} files."
        ));
    }
    if !attachment_paths.is_empty() && harness == "fx" {
        return Err("This provider does not support attachments.".into());
    }
    Ok(())
}

fn with_window_label(action: IslandAction, label: String) -> IslandAction {
    match action {
        IslandAction::QuickLaunch {
            prompt,
            cwd,
            harness,
            model,
            draft,
            attachment_paths,
            reveal,
            ..
        } => IslandAction::QuickLaunch {
            window_label: Some(label),
            prompt,
            cwd,
            harness,
            model,
            draft,
            attachment_paths,
            reveal,
        },
        other => other,
    }
}

#[tauri::command]
pub fn agent_island_inspect_files(paths: Vec<String>) -> Result<Vec<IslandDropFileInfo>, String> {
    let infos = crate::fs::inspect_paths(paths);
    Ok(infos
        .into_iter()
        .map(|info| IslandDropFileInfo {
            path: info.path,
            name: info.name,
            size: info.size,
            is_dir: info.is_dir,
        })
        .collect())
}

#[tauri::command]
pub fn agent_island_set_quick_prompt_shortcut(
    app: AppHandle,
    state: State<'_, AgentIslandState>,
    enabled: bool,
    shortcut: Option<String>,
) -> Result<String, String> {
    let raw = shortcut
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(crate::global_shortcut::DEFAULT_QUICK_PROMPT_SHORTCUT);
    let next = crate::global_shortcut::parse_shortcut(raw)?;
    let shortcuts = app.global_shortcut();
    let mut current = state
        .quick_prompt_shortcut
        .lock()
        .map_err(|_| "island shortcut lock poisoned")?;

    if enabled {
        if *current == Some(next) {
            return Ok(raw.to_string());
        }
        #[cfg(target_os = "macos")]
        if crate::quick_composer::active_shortcut(&app).as_ref() == Some(&next) {
            return Err(format!(
                "{raw} is already assigned to Quick Composer. Pick a different shortcut in Settings."
            ));
        }
        shortcuts
            .register(next)
            .map_err(|err| format!("Could not claim {raw}: {err}"))?;
        if let Some(previous) = *current {
            if let Err(err) = shortcuts.unregister(previous) {
                let _ = shortcuts.unregister(next);
                return Err(format!("Could not release {previous}: {err}"));
            }
        }
        *current = Some(next);
    } else if let Some(previous) = current.take() {
        let _ = shortcuts.unregister(previous);
    }
    Ok(raw.to_string())
}

#[tauri::command]
pub fn agent_island_open_quick_prompt(
    app: AppHandle,
    state: State<'_, AgentIslandState>,
) -> Result<(), String> {
    open_quick_prompt(&app, &state)
}

fn current_hook_server_status(state: &AgentIslandState) -> HookServerStatus {
    if let Some(server) = state.hook_server.lock().ok().and_then(|g| g.clone()) {
        return server.status();
    }
    let error = state.hook_error.lock().ok().and_then(|g| g.clone());
    HookServerStatus {
        running: false,
        transport: if cfg!(windows) {
            "tcp".to_string()
        } else {
            "uds".to_string()
        },
        endpoint: String::new(),
        port: None,
        state_file: hook_protocol::default_state_file_path()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default(),
        active_external_sessions: 0,
        pending_requests: 0,
        error,
    }
}

#[tauri::command]
pub fn agent_island_get_hook_status(state: State<'_, AgentIslandState>) -> HookServerStatus {
    current_hook_server_status(&state)
}

#[tauri::command]
pub fn agent_island_hook_doctor(state: State<'_, AgentIslandState>) -> HookDoctorReport {
    hook_adapters::run_hook_doctor(current_hook_server_status(&state))
}

#[tauri::command]
pub fn agent_island_install_cli_hook(cli: String) -> Result<CliHookStatus, String> {
    hook_adapters::install_cli_hook(cli.trim())
}

#[tauri::command]
pub fn agent_island_uninstall_cli_hook(cli: String) -> Result<CliHookStatus, String> {
    hook_adapters::uninstall_cli_hook(cli.trim())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_session(id: &str, phase: &str, updated_at: u64) -> IslandSessionItem {
        IslandSessionItem {
            id: id.into(),
            source: "pulsecode".into(),
            window_label: None,
            tab_id: Some("tab-1".into()),
            project_name: "PulseCode".into(),
            cwd: "/repo".into(),
            title: format!("Session {id}"),
            harness: "claude".into(),
            mascot_name: None,
            mascot_color: None,
            phase: phase.into(),
            active_tool_label: None,
            diff_stats: None,
            subagent_count: 0,
            updated_at,
            is_focused_in_workspace: false,
            external_session_id: None,
            terminal_pid: None,
            supports_blocking_approvals: None,
        }
    }

    #[test]
    fn merges_multiple_workspaces_and_tags_window_label() {
        let mut hub = HubInner::new();
        hub.workspaces.insert(
            "main".into(),
            IslandWorkspaceSnapshot {
                window_label: "main".into(),
                window_focused: false,
                sessions: vec![sample_session("s1", "running", 100)],
                attention_queue: vec![],
                usage_summary: None,
                recent_projects: vec![IslandRecentProject {
                    cwd: "/a".into(),
                    name: "a".into(),
                    default_harness: None,
                }],
                active_session_id: Some("s1".into()),
                updated_at: 100,
            },
        );
        hub.workspaces.insert(
            "window-2".into(),
            IslandWorkspaceSnapshot {
                window_label: "window-2".into(),
                window_focused: true,
                sessions: vec![sample_session("s2", "waiting_approval", 200)],
                attention_queue: vec![],
                usage_summary: Some(IslandUsageSummary {
                    provider: "claude".into(),
                    label: "5h".into(),
                    used_percent: 42.0,
                    reset_at: None,
                }),
                recent_projects: vec![IslandRecentProject {
                    cwd: "/a".into(),
                    name: "a".into(),
                    default_harness: None,
                }],
                active_session_id: Some("s2".into()),
                updated_at: 200,
            },
        );

        let snap = hub.build_snapshot(Instant::now());
        assert_eq!(snap.sessions.len(), 2);
        assert_eq!(snap.sessions[0].id, "s2");
        assert_eq!(snap.sessions[0].window_label.as_deref(), Some("window-2"));
        assert_eq!(snap.sessions[1].window_label.as_deref(), Some("main"));
        assert_eq!(snap.recent_projects.len(), 1);
        assert_eq!(snap.active_session_id.as_deref(), Some("s2"));
        assert_eq!(snap.usage_summary.unwrap().used_percent, 42.0);
    }

    #[test]
    fn delivery_state_reflects_silence_and_health() {
        let mut hub = HubInner::new();
        hub.enabled = true;
        hub.healthy = true;
        let now = Instant::now();
        assert!(hub.delivery_state(now).active_and_unsilenced);

        hub.display_controller.set_silenced(true, now);
        assert!(!hub.delivery_state(now).active_and_unsilenced);

        hub.display_controller.set_silenced(false, now);
        hub.healthy = false;
        assert!(!hub.delivery_state(now).active_and_unsilenced);
    }

    #[test]
    fn dismissed_attention_items_are_filtered_out() {
        let mut hub = HubInner::new();
        hub.workspaces.insert(
            "main".into(),
            IslandWorkspaceSnapshot {
                window_label: "main".into(),
                window_focused: false,
                sessions: vec![],
                attention_queue: vec![IslandAttentionItem {
                    id: "ci:1".into(),
                    priority: "ci_failed".into(),
                    title: "PR #1".into(),
                    subtitle: "failed".into(),
                    project_label: "repo".into(),
                    timestamp: 10,
                    window_label: None,
                    session_id: None,
                    tab_id: None,
                    cwd: "/repo".into(),
                    request_id: None,
                    tool_preview: None,
                    questions: None,
                    repo: Some("o/r".into()),
                    pr_number: Some(1),
                    is_focused_in_workspace: false,
                    source: None,
                    external_session_id: None,
                    hook_request_id: None,
                    cli: None,
                }],
                usage_summary: None,
                recent_projects: vec![],
                active_session_id: None,
                updated_at: 10,
            },
        );
        hub.dismissed_attention_ids.insert("ci:1".into(), 10);
        let snap = hub.build_snapshot(Instant::now());
        assert!(snap.attention_queue.is_empty());
    }

    #[test]
    fn validates_quick_launch_inputs_and_attachment_limits() {
        assert!(validate_quick_launch("   ", "/repo", "claude", &[]).is_err());
        assert!(validate_quick_launch("hi", "  ", "claude", &[]).is_err());
        assert!(validate_quick_launch("hi", "/repo", "fx", &["/a.png".into()]).is_err());
        let too_many: Vec<String> = (0..21).map(|i| format!("/f{i}.txt")).collect();
        assert!(validate_quick_launch("hi", "/repo", "claude", &too_many).is_err());
        let huge = "a".repeat(MAX_QUICK_PROMPT_BYTES + 1);
        assert!(validate_quick_launch(&huge, "/repo", "claude", &[]).is_err());
        assert!(validate_quick_launch("", "/repo", "claude", &["/a.png".into()]).is_ok());
        assert!(validate_quick_launch("run tests", "/repo", "claude", &[]).is_ok());
    }

    #[test]
    fn quick_launch_and_attach_files_roundtrip_and_tag_window() {
        let attach: IslandAction = serde_json::from_value(serde_json::json!({
            "kind": "attachFiles",
            "windowLabel": "window-2",
            "sessionId": "s1",
            "paths": ["/tmp/a.png"]
        }))
        .unwrap();
        assert_eq!(attach.target_window_label(), Some("window-2"));

        let launch: IslandAction = serde_json::from_value(serde_json::json!({
            "kind": "quickLaunch",
            "prompt": "Fix build",
            "cwd": "/repo",
            "harness": "codex",
            "draft": true,
            "attachmentPaths": ["/tmp/err.log"],
            "reveal": false
        }))
        .unwrap();
        assert_eq!(launch.target_window_label(), None);
        let tagged = with_window_label(launch, "window-3".into());
        assert_eq!(tagged.target_window_label(), Some("window-3"));
    }
}
