# PulseCode Agent Dynamic Island — Design Specification

**Date:** 2026-12-24
**Status:** Ready for user approval (builder-checked)
**Approach:** Option C — Full Suite, shipped in 3 independent phases
**Target Platforms:** Windows 10/11 (primary parity focus), macOS, Linux (best-effort)

---

## 1. Intent & Why

Developers using PulseCode run multiple autonomous coding agent sessions (Claude Code, Codex, Gemini CLI, OpenCode, Cursor, Pi, Pulse agents, and orchestrated subagents) while working in a browser, editor, or terminal. Today:

- Existing floating surfaces in PulseCode (`src-tauri/src/quick_composer.rs` and `src-tauri/src/pulse_agent_chat.rs`) are **macOS-only** (`#[cfg(target_os = "macos")]` in `src-tauri/src/lib.rs`). Windows users have only a system tray icon (`src-tauri/src/tray.rs`) and standard toast notifications.
- When an agent pauses for a tool approval, asks a clarifying question, hits a CI failure, or completes a task, the user must Alt+Tab back into PulseCode, locate the right workspace/tab, read context, and reply.
- Dragging a screenshot or file into an active agent or firing off a quick prompt from another app requires switching windows on Windows.
- External CLI agents running in standalone terminals (`claude`, `codex`, `opencode`, etc.) are only discoverable read-only on disk via `src-tauri/src/external_sessions/`; they cannot surface live approvals or real-time status in an always-visible HUD.

**Goal:** Add a native-feeling, low-overhead **Agent Dynamic Island** anchored at the top-center of the active display on Windows and macOS (with best-effort Linux support) that:
1. Surfaces live agent activity, Pulse mascot state, inline diff counters, and quota/usage pressure at a glance without stealing focus.
2. Lets the user approve/deny tool calls, answer clarifying questions, review CI failures/completions, and jump directly to the exact workspace tab/session with one click.
3. Extends into a cross-platform Quick Prompt launcher and drag-and-drop file attachment shelf (Phase 2).
4. Optionally bridges external terminal CLI agents via a local hook server so both PulseCode-hosted and terminal-hosted agents share one Dynamic Island (Phase 3).

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Cross-platform first:** Windows 10/11 and macOS are first-class citizens from Phase 1.
- **Zero new Rust crates in Phase 1–2:** Reuse PulseCode's existing Tauri v2, `windows-sys` (adding only `Win32_Graphics_Gdi` and `Win32_UI_Shell` features), `webview2-com`, `objc2-app-kit`, and `tauri-plugin-global-shortcut` (moved from macOS-only to cross-platform in `src-tauri/Cargo.toml`).
- **Zero-hack integration for PulseCode sessions:** Reuse `buildAttentionQueue` (`src/features/notifications/model/attentionQueue.ts`), `pendingApprovalNoticesForSession` / `hiddenApprovalNotices` (`src/features/notifications/model/approvalToast.ts`), `UsagePanel` rate limits, and `MonoRailMascot` without duplicating agent state machines.
- **Focus-safe & non-intrusive:** Hovering, updating, peeking, or auto-expanding on a notification must **never** steal keyboard focus from the user's active app unless the user explicitly clicks an input field (e.g., Deny feedback, Question text box, or Quick Prompt).
- **Near-zero idle overhead:** Adaptive polling and animation throttling when no agents are active.
- **Clean phased delivery:** Each phase ships independently behind its own setting/toggle and leaves `main` releasable with all push-gate checks green.

### Non-Goals
- General-purpose consumer notch widgets (music lyrics, Spotify controls, weather, alarms, calendar). PulseCode's Island is **strictly developer / agent focused**.
- Replacing the main PulseCode workspace window or full conversation view.
- Mobile OS-level Dynamic Island (iOS Live Activities / Android ongoing notification) — out of scope for this desktop spec.
- Building a separate standalone app or Electron runtime.

### Anti-Goals (Failure Conditions Even If Technically Working)
- **Focus stealing:** Typing in VS Code or a browser and having keystrokes hijacked because an agent finished or asked for approval.
- **Click blocking:** Transparent padding around the pill swallowing clicks meant for browser tabs, window titlebars, or macOS menu bar items.
- **Notification spam while looking at PulseCode:** Popping up blocking cards over the very PulseCode session the user is already focused on.
- **Memory/CPU bleed:** Unbounded polling or Objective-C autorelease leaks (e.g., querying `NSScreen` on a Tokio thread without an autorelease pool).
- **Breaking quit / window management:** Counting the Island as a workspace window in `is_workspace_window()` so closing the main window leaves an orphaned process or blocks Quit confirmation.

---

## 3. Constraints & Verified Codebase Facts

- **Stack:** Tauri v2 (`src-tauri/`), React 19 + TypeScript + Vite (`src/`, `vite.config.ts`), Tailwind CSS v4.
- **Existing multi-window pattern:** `vite.config.ts` already builds separate lightweight HTML entrypoints (`index.html`, `quick-composer.html`, `mono-chat.html`). Capabilities are scoped in `src-tauri/capabilities/default.json` via explicit `webviews` allowlist.
- **Workspace window isolation:** `src-tauri/src/window.rs::is_workspace_window(label)` filters out non-workspace utility windows (`QUICK_COMPOSER_LABEL`, `QUICK_COMPOSER_GIT_LABEL`, `mono-chat`, `PULSE_AGENT_CHAT_PREFIX`). `AGENT_ISLAND_LABEL = "agent-island"` MUST be excluded here too.
- **Preferences sync:** Any `localStorage` key prefixed with `pulsecode.` (excluding `EPHEMERAL_KEYS`) automatically mirrors to SQLite `kv_preferences` (`src/features/settings/model/kvPreferences.ts`) and triggers `window.addEventListener("storage", ...)` across webviews.
- **Multi-workspace model:** PulseCode supports multiple concurrent workspace windows (`main`, `window-1`, `window-2`, ...). Each workspace window owns its own in-memory sessions (`sessionsRef.current` in `src/app/App.tsx`). Therefore, the Island **cannot** assume a single `"main"` window — Rust must aggregate snapshots keyed by `windowLabel` and route actions (`approve`, `deny`, `answerQuestion`, `focusSession`, `attachFiles`, `quickLaunch`) back to the specific owning `windowLabel`.
- **Approval & Question handlers:** `src/app/App.tsx` already exposes `onApproval(sessionId, requestId, decision)` and `onQuestionReply(sessionId, requestId, reply)` (used by the mobile command router at lines ~9560–9605 and orchestrator at lines ~12230–12240).
- **Mandatory push/release gate:** All code must pass `npm run check:web`, `npm --prefix website exec -- tsc --noEmit`, `cargo fmt --check`, `cargo check --workspace`, and `cargo test`. No legacy brand names or rebrand wording in user-facing copy.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **Option A: Lean Agent Island v1** | Cross-platform floating pill (Windows + macOS), live status/mascot/diff/quota, 1-click Approvals/Questions/CI/Completions via `AttentionQueue`, hover session list, jump-back, smart suppression. | Fastest to ship, lowest risk; lacks WinFloat-style file drop and Windows quick prompt, and does not monitor external CLI terminals. | Forms **Phase 1** |
| **Option B: Option A + WinFloat Extras** | Adds drag-and-drop file shelf (drop onto Island → attach to active session) and cross-platform Quick Prompt bar via global shortcut. | Medium scope; brings full Windows parity for quick capture/launch; still limited to PulseCode-hosted sessions. | Forms **Phase 2** |
| **Option C: Full Suite (Phased)** | Delivers **Phase 1** (Core Agent Island), then **Phase 2** (File Drop Shelf + Cross-Platform Quick Prompt), then **Phase 3** (Local Hook Server + Hook Manager/Doctor for external terminal CLIs). | Larger total scope, but phased boundaries keep each milestone shippable, testable, and independently toggleable. | **Selected by user** |

**Rejected alternatives:**
- **Native SwiftUI + WinUI 3 separate binaries:** Would require maintaining two native UI stacks outside React/Tauri and duplicating theme/mascot/diff/approval rendering. Since PulseCode already runs a Tauri v2 backend + shared WebView runtime, a dedicated lightweight Tauri window avoids a second app stack while staying light (~15–30 MB incremental WebView overhead).
- **Overlay inside main window only:** Fails the core user need (monitoring and approving agents while working in VS Code, browser, or full-screen apps).

---

## 5. Shared Architecture (Foundation for All Phases)

### 5.1 Dedicated Lightweight Window & Entrypoint
- **HTML entrypoint:** `agent-island.html` (transparent `html`/`body`/`#root`, `overflow: clip`, matching `quick-composer.html`).
- **Vite build input:** Add `agentIsland: "agent-island.html"` in `vite.config.ts`.
- **Frontend root:** `src/features/island/main.tsx` (syncs theme/accent/dark-mode via `appearance.ts` + `storage` event, never boots workspace or harness adapters).
- **Tauri window label:** `pub const AGENT_ISLAND_LABEL: &str = "agent-island";` in `src-tauri/src/window.rs`, excluded in `is_workspace_window()`.
- **Capabilities:** Add `"agent-island"` to `webviews` in `src-tauri/capabilities/default.json`.
- **Window creation:** Created lazily (when enabled in Settings, default **enabled on desktop** or opt-in — see Section 7.5 for exact default) in `src-tauri/src/agent_island.rs` with:
  - `transparent(true)`, `decorations(false)`, `shadow(false)`, `always_on_top(true)`, `skip_taskbar(true)`, `resizable(false)`, `visible(false)`, `focused(false)`.
  - Initial logical size: `420 x 48` (centered at `y = 0` on target monitor).

### 5.2 OS-Specific Window & Input Handling (`src-tauri/src/agent_island/`)
Split cleanly into:
- `src-tauri/src/agent_island/mod.rs` — public Tauri commands, state hub, action router.
- `src-tauri/src/agent_island/display_controller.rs` — outer state machine (`Dormant` / `Compact` / `Visible`), peek timer, progressive `Esc` 30s silence, wake silence.
- `src-tauri/src/agent_island/monitor.rs` — display enumeration (`primary`, `auto` cursor-following, or specific monitor ID) and background cursor-monitor tracker.
- `src-tauri/src/agent_island/platform_windows.rs` — Windows-specific Win32 + WebView2 integration.
- `src-tauri/src/agent_island/platform_macos.rs` — macOS AppKit / `NSPanel` / Spaces integration.
- `src-tauri/src/agent_island/platform_other.rs` — Linux/other best-effort fallback.

**Windows implementation contract (`platform_windows.rs`):**
1. **Non-activating top-most presentation:** Apply `WS_EX_NOACTIVATE` + `WS_EX_TOOLWINDOW` on the HWND so showing/resizing/clicking-through never steals focus or appears in Alt+Tab. Only when the user explicitly interacts with a text input (`set_island_focusable(true)`) temporarily clear `WS_EX_NOACTIVATE` and call `set_focus()`, restoring `WS_EX_NOACTIVATE` on blur/collapse.
2. **Click-through + Z-order-aware hover:** When collapsed/transparent padding is idle, call `window.set_ignore_cursor_events(true)` so clicks pass through to underlying browser tabs/titlebars. A lightweight `is_cursor_over_island` check reads `GetCursorPos` + `WindowFromPoint` + walks `GetWindow(hwnd, GW_HWNDPREV)` (bounded to 256 steps) to confirm the Island is not covered by another window above it; only when the cursor enters the actual pill bounding box (with configurable hit-slop) does Rust/UI toggle `set_ignore_cursor_events(false)`.
3. **Display & DPI hot-plugging:** Subclass the HWND with `SetWindowSubclass` to listen for `WM_DISPLAYCHANGE` and `WM_DPICHANGED` (cleaning up on `WM_NCDESTROY`), debouncing 150ms and emitting `agent_island_display_changed` so the pill re-centers accurately on monitor/DPI changes.
4. **Atomic resize + WebView2 bounds sync:** Perform `set_position` + `set_size` (Physical pixels scaled by `monitor.scale_factor()`) inside a single `run_on_main_thread` callback, then call `webview.controller().NotifyParentWindowPositionChanged()` so WebView2 hit-testing and accessibility bounds stay aligned.

**macOS implementation contract (`platform_macos.rs`):**
1. **Fullscreen Spaces & notch alignment:** Set `NSWindow` collection behavior to `CanJoinAllSpaces | CanJoinAllApplications | FullScreenAuxiliary | Stationary | IgnoresCycle` (clearing conflicting bits first), `setCanHide(false)`, `setLevel(NSScreenSaverWindowLevel + 1)`, and `orderFrontRegardless()`.
2. **Non-activating focus control:** Re-use PulseCode's non-activating panel discipline (from `src-tauri/src/quick_composer.rs`); only call `makeKeyWindow()` when an interactive text input is focused, and `resignKeyWindow()` on collapse/Esc.
3. **Memory safety on monitor polling:** Wrap all monitor/cursor queries on background threads in `objc2::rc::autoreleasepool(|_| ...)` to prevent `NSScreen` ObjC object leaks.

**Linux implementation contract (`platform_other.rs`):**
- Best-effort `always_on_top(true)`, `decorations(false)`, `skip_taskbar(true)`, centered at top of primary monitor, using standard Tauri `set_position`/`set_size`/`set_ignore_cursor_events`. Graceful degradation on Wayland where global cursor positioning or absolute window placement may be restricted by the compositor (expose a clear note in Settings on Wayland).

### 5.3 Outer State Machine & Energy Policy
**Outer visual states (`IslandOuterState`):**
1. **`hidden`** — Window hidden or 0-alpha click-through (`Quiet` mode idle, or user pressed `Esc` twice, or `wakeSilenced`, or `smartFocusSuppressed`).
2. **`micro`** — Minimal thin pill (~160px × 32px) at top-center showing a subtle Pulse status dot / mascot silhouette when `Persistent` mode is on and all agents are idle.
3. **`compact`** — Active pill (~280–420px × 38–42px) showing:
   - Left: Pulse mascot / agent harness icon + animated activity pulse + active count badge (if >1 active).
   - Center: Highest-priority session status — e.g., `PulseCode · Edit auth.ts +18 -4` or `Approve: bash (npm test)` or `CI failed: PR #42`.
   - Right: Subtle quota/rate-limit pill (when usage data is present) or attention indicator dot.
4. **`expanded`** — Smoothly morphed card (~440–520px wide, dynamic height capped at 480px) showing one of:
   - **Blocking Overlay** (auto-expands on blocking events unless suppressed): Tool Approval card, Clarifying Question card, CI Failure card, or Completion/Error card.
   - **Hover Session List** (on hover/click of compact/micro pill): All active & attention-needed sessions sorted by priority, with quick search (`/`), status filters (`All` / `Needs you`), 1-click jump-back, and inline approve/deny shortcuts.
   - **Quick Prompt Panel** (Phase 2, via global shortcut or `+` button).
   - **File Drop Target** (Phase 2, auto-expands to drop zone when dragging files over top edge).

**Interaction & Suppression Rules:**
- **Modes:**
  - `Persistent` (default): `micro` when idle, `compact` when running, `expanded` on hover or blocking event.
  - `Quiet`: `hidden` when idle/running, peeks `compact` (3s) on completion, auto-expands on blocking approval/question/error.
- **Smart Focus Suppression:** If the owning PulseCode workspace window is currently focused AND the attention item belongs to the currently focused conversation pane (`isSessionConversationFocused` from `approvalToast.ts`), do **not** auto-expand a blocking card (the user is already looking right at it). Compact pill may still stay passive or hide in Quiet mode.
- **OS Toast Deduplication (agreed):** When the Agent Island is enabled, healthy, and not silenced, suppress duplicate native Windows/macOS OS toast notifications (`src/features/notifications/hooks/useInputNotifications.ts` / `src-tauri/src/notifications.rs`) for approvals, questions, and completions handled by the Island. Automatically fall back to normal OS toasts whenever the Island is disabled, `Esc`-silenced, or failed to initialize.
- **Progressive `Esc`:** `expanded` → `compact` → `hidden` (sets 30s silence window so hover does not immediately re-pop).
- **Post-sleep wake silence:** If wall-clock tick jumps by >45s (machine woke from sleep), suppress non-blocking completion/response peeks for 10s so stale events don't flood the screen.
- **Adaptive Energy Policy:**
  - `active` (any session running / waiting approval / waiting input): hover poll 120ms, full animation FPS (1.0×).
  - `idle-visible` (micro/compact visible, no active turns): hover poll 250ms, reduced FPS (0.75×).
  - `quiet-background` (hidden, no active sessions): hover poll 500ms (or paused when hidden & Quiet mode), animations paused.

---

## 6. Data Flow & Multi-Workspace IPC Contract

Because PulseCode can have multiple workspace windows (`main`, `window-1`, ...), Rust acts as the single **State Hub & Action Router** in `src-tauri/src/agent_island/mod.rs`:

```text
Workspace Window(s) (App.tsx)                    Rust Hub (agent_island.rs)                Island WebView (agent-island.html)
─────────────────────────────                    ──────────────────────────                ──────────────────────────────────
1. Publishes compact IslandWorkspaceSnapshot ──▶ Stores per windowLabel, merges with   ──▶ Emits "agent_island_state"
   (throttled ~150ms + immediate on approval/    Phase 3 external CLI sessions,            (single unified IslandSnapshot)
   question/completion change)                   drives DisplayController transitions

2. Listens to "agent_island_action"          ◀── Routes action by target windowLabel   ◀── Invokes agent_island_dispatch(action)
   (Approve / Deny / AnswerQuestion /            (or handles directly in Rust for          (returns Result<(), String> with
   FocusSession / AttachFiles / QuickLaunch)     Phase 3 external hook responses)          10s timeout & ack)
```

### Key Snapshot Schema (`IslandSnapshot`)
- `sessions: IslandSessionItem[]` — each has:
  - `id`, `source: "pulsecode" | "external"`, `windowLabel?: string`, `tabId?: string`, `projectName`, `cwd`, `title`, `harness`, `mascot?`, `phase: "running" | "waiting_approval" | "waiting_question" | "error" | "completed" | "idle"`, `activeToolLabel?`, `diffStats?: { added: number; removed: number }`, `subagentCount: number`, `updatedAt: number`, `isFocusedInWorkspace: boolean`.
- `attentionQueue: IslandAttentionItem[]` — derived from `buildAttentionQueue` + pending approval/question payloads (tool name, command/path preview, risk/diff snippet, question prompt + selectable options, `requestId`, `sessionId`, `windowLabel`).
- `usageSummary?: { provider: string; label: string; usedPercent: number; resetAt?: number }` — primary active provider's quota/rate-limit snapshot from existing usage state.
- `recentProjects: { cwd: string; name: string; defaultHarness?: string }[]` — populated for Phase 2 Quick Prompt.
- `activeSessionId?: string` — currently focused session in the most recently active workspace window (default target for Phase 2 file drop).

### Action Schema (`IslandAction`)
- `{ kind: "respondApproval", windowLabel?, sessionId, requestId, decision: "allow" | "deny", feedback?: string }`
  - **PulseCode session semantics (agreed):** `ApprovalDecision` (`"allow" | "deny"`) remains unchanged across all harness adapters. When `decision === "deny"` and a non-empty `feedback` note is provided, the owning workspace window calls `onApproval(sessionId, requestId, "deny")` and immediately dispatches `feedback` as a follow-up / steer user message via the existing `submitSessionRef.current(sessionId, feedback, [], { followsUp: true })` path (matching `src/app/App.tsx`).
- `{ kind: "answerQuestion", windowLabel?, sessionId, requestId, reply: UserQuestionReply }`
- `{ kind: "focusSession", windowLabel?, sessionId, tabId?, cwd }` — unminimizes + focuses owning workspace window, switches to exact tab/session (or focuses external terminal in Phase 3).
- `{ kind: "focusCiPr", windowLabel?, cwd, repo, number }` — opens PR/CI view in owning workspace window.
- `{ kind: "dismissAttention", id }`
- **Phase 2:**
  - `{ kind: "attachFiles", windowLabel?, sessionId, paths: string[] }` — routes local file paths into the target session's composer attachment pipeline (reusing existing desktop file-staging limits: max 20 files, 20 MiB embed cap).
  - `{ kind: "quickLaunch", prompt: string, cwd: string, harness: string, model?: string, draft?: boolean, attachmentPaths?: string[] }` — delivers to an active workspace window (or spawns a new workspace window via `window::open_session_window`) reusing the `QuickLaunch` delivery semantics from `quick_composer.rs`.
- **Phase 3:**
  - `{ kind: "externalRespondApproval", externalSessionId, hookRequestId, decision: "allow" | "deny", reason?: string }`
  - `{ kind: "externalOpenInPulseCode", externalSessionId, harness, cwd }` — leverages existing external session import/handoff flow.

**Safety invariants:**
- Every action carries a unique `actionId` with ack/timeout so stale or already-answered approvals show an inline error pill ("Already answered in workspace") rather than silently failing.
- Never serialize full transcripts, file contents, or secrets into `IslandSnapshot` — previews are truncated (e.g., max 400 chars for tool command/args, max 20 lines for diff preview).

---

## 7. Phase Breakdown

### Phase 1: Core Agent Dynamic Island (MVP Ship)
**Goal:** Cross-platform (Windows + macOS + best-effort Linux) floating Agent Dynamic Island for all PulseCode sessions, approvals, questions, CI alerts, and completions.

1. **Rust backend (`src-tauri/src/agent_island/`):**
   - Window creation/lifecycle (`AGENT_ISLAND_LABEL`), `is_workspace_window()` exclusion, capability entry.
   - `platform_windows.rs` (`WS_EX_NOACTIVATE`/`WS_EX_TOOLWINDOW`, Z-order hover check, `WM_DISPLAYCHANGE`/`WM_DPICHANGED` subclass, WebView2 `NotifyParentWindowPositionChanged`).
   - `platform_macos.rs` (Spaces/fullscreen overlay level, non-activating focus, `autoreleasepool` polling).
   - `display_controller.rs` + `monitor.rs` (multi-monitor `primary` / `auto` / specific display).
   - State Hub + Action Router commands (`agent_island_sync_workspace`, `agent_island_get_state`, `agent_island_dispatch`, `agent_island_ack_action`, `agent_island_resize`, `agent_island_set_focusable`, `agent_island_set_ignore_cursor`, `agent_island_is_cursor_over`, `agent_island_list_displays`, `agent_island_set_enabled`).
2. **Workspace bridge (`src/features/island/model/workspaceBridge.ts` wired into `App.tsx`):**
   - Pure selector deriving `IslandWorkspaceSnapshot` from `sessions`, `tabs`, `unseenFinishedIds`, `failedPrChecks`, `usage`, and window focus state.
   - Throttled publisher (150ms coalesce; immediate flush on approval/question/error/completion).
   - Action listener executing `onApproval`, `onQuestionReply`, and tab/session focus + window unminimize/foreground.
3. **Island UI (`agent-island.html` + `src/features/island/`):**
   - Pure state machine (`islandInteraction.ts`) + energy policy (`energyPolicy.ts`) with full Vitest coverage.
   - Smooth morphing shell (CSS spring/cubic-bezier transitions + `prefers-reduced-motion` support + Low/Standard animation tier).
   - `CollapsedPill`: Pulse mascot (`MonoRailMascot` lightweight states), active tool + `+add/-del` diff ticker, session count badge, optional quota bar.
   - `BlockingOverlay`:
     - **ApprovalCard:** Tool name, sanitized command/file preview, `Allow`, `Deny`, and optional `Deny with note` input (triggers `set_island_focusable(true)` only when opened; sends `"deny"` followed by the note as a follow-up/steer message to the session).
     - **QuestionCard:** Question prompt, option buttons, custom text input, `Skip`.
     - **CiFailureCard & CompletionCard:** Summary + `Open in PulseCode` jump button + `Dismiss`.
     - **Queue pager:** `1 / 3` navigation when multiple blocking items wait simultaneously.
   - `HoverSessionList`: Priority-sorted sessions with `/` search filter, `Needs you` toggle, live phase badges, and 1-click jump-back.
4. **Notification deduplication (`src/features/notifications/`):**
   - Expose lightweight Island delivery state (`islandActiveAndUnsilenced: boolean`, pushed from Rust `agent_island` hub) to `useInputNotifications.ts` / `notificationDelivery.ts` so duplicate OS toasts are suppressed while the Island handles alerts, and automatically re-enabled if the Island is disabled, `Esc`-silenced, or unavailable.
5. **Settings UI (`src/features/settings/`):**
   - New **Agent Island** section in Settings (persisted via `pulsecode.island.*` keys):
     - Enable / Disable Island (default: **Enabled** on Windows & macOS, **Disabled** by default on Linux Wayland until opted in).
     - Mode: `Persistent` (default) vs `Quiet` (only appears on attention/completion).
     - Display target: `Primary` / `Follow cursor (Auto)` / specific monitor dropdown.
     - Smart suppression when PulseCode session is focused (default: **On**).
     - Show quota bar in pill (default: **On**).
     - Animation tier: `Standard` / `Reduced` (mirrors WinFloat's lightweight performance option).
     - Tray menu toggle ("Show/Hide Agent Island") in `src-tauri/src/tray.rs` (Windows) and menu bar (macOS).

---

### Phase 2: WinFloat-Inspired Productivity (File Drop Shelf + Cross-Platform Quick Prompt)
**Goal:** Turn the Island into an active input surface — attach files and launch agents from anywhere on Windows & macOS without switching windows.

1. **Drag-and-Drop File Shelf into Active Agent (agreed scope):**
   - **Activation boundary:** File drop activates whenever the Island is visible (`Persistent` micro/compact or an active `compact` pill). It intentionally does **not** install global top-edge drag hooks to wake from `Quiet`/hidden mode, avoiding Windows Aero Snap false triggers.
   - When the user drags files over the visible Island, it morphs into a crisp drop-target shelf showing the target session (`Drop to attach to: <Project> — <Session>` with a quick session switcher pill if multiple sessions are open).
   - Uses Tauri's native window drag-drop event (`tauri://drag-drop` / `onDragDropEvent`) so OS file paths from Windows Explorer, macOS Finder, or screenshots arrive directly without reading bytes in the Island webview.
   - Supports **staging multiple files** in the shelf briefly (like WinFloat's tray) with `Attach to session` or `Attach & Quick Prompt`, plus `Clear`.
   - **Silent background attachment:** Clicking `Attach to session` attaches files silently in the background into the target session's draft composer without stealing focus or switching tabs. To support unmounted tabs cleanly, Phase 2 lifts per-session pending draft attachments from component-local state in `src/features/sessions/ui/Composer.tsx` into workspace-level state keyed by `sessionId` in `App.tsx` (syncing cleanly when that tab mounts/focuses).
   - Enforces PulseCode's existing desktop staging limits (max 20 attachments, 20 MiB cap) and shows a clear inline error if exceeded.
2. **Cross-Platform Quick Prompt Bar (Windows + macOS + Linux):**
   - Promote `tauri-plugin-global-shortcut` in `src-tauri/Cargo.toml` from macOS-only to desktop-wide (zero new deps — already in `Cargo.lock`).
   - Configurable global shortcut (default: `Ctrl+Shift+Space` on Windows/Linux, `Command+Shift+Space` on macOS — with conflict detection so macOS does not collide with `quick_composer` if both are enabled; user can choose Quick Composer or Island Quick Prompt as the shortcut target).
   - Pressing the shortcut expands the Island in focusable Quick Prompt mode (`set_island_focusable(true)`):
     - Project selector (recent PulseCode projects), Harness + Model pill, Prompt textarea, attached shelf files, and `Run` / `Save as Draft` buttons.
     - Reuses `quickLaunch` delivery to the active workspace window (or spawns one cleanly), then collapses the Island back to `compact` without forcing the workspace window over the user's current app (unless "Focus workspace on launch" is checked).

---

### Phase 3: External CLI Hook Server & Terminal Sessions
**Goal:** Monitor and approve external CLI agents running outside PulseCode (e.g., Claude Code, Codex CLI, OpenCode, Gemini CLI in Windows Terminal, PowerShell, iTerm2, tmux, WSL) directly inside PulseCode's Agent Dynamic Island.

1. **Local Authenticated Hook Server (`src-tauri/src/agent_island/hook_server.rs`):**
   - **Transport:** Loopback TCP (`127.0.0.1:<ephemeral-or-configured-port>`) on Windows; per-user Unix Domain Socket (`~/.pulsecode/island-hook.sock`, `0600` permissions) on macOS/Linux.
   - **WSL2 interop *(engineer's call)*:** On Windows WSL2, installed WSL hooks invoke the Windows PulseCode executable through WSL interop so traffic stays strictly on Windows loopback `127.0.0.1` without opening NAT/firewall interfaces or shipping a separate Linux bridge binary.
   - **Security:** Every hook connection MUST present a per-install random 256-bit bearer token stored in an owner-only state file (`0600` / Windows user ACL). Rejects non-loopback peers and malformed payloads (strict 256 KiB request cap).
   - **Protocol:** Normalized JSON hook events (`session_start`, `tool_start`, `tool_end`, `permission_request`, `question_request`, `turn_complete`, `session_end`, `error`). Blocking permission/question requests hold the hook connection open (with configurable timeout, e.g., 5 min) until the user clicks `Allow` / `Deny` (with optional native deny reason where supported) in the Island, then write the structured decision back to the CLI hook; if PulseCode is closed or times out, the hook cleanly falls back to the terminal prompt (never hangs the CLI).
2. **Thin Hook Bridge (`PulseCode hook-bridge` subcommand) *(engineer's call)*:**
   - Because `pulsecode-cli` is currently only bundled on Windows (not macOS/Linux), add `hook-bridge` as a fast CLI subcommand on the **main desktop executable** (`src-tauri/src/main.rs`, right beside existing `control` and `app` subcommands, resolved via `std::env::current_exe()`). This works identically on Windows, macOS, and Linux with zero release-packaging changes and zero extra binaries.
   - Reads hook JSON from stdin, posts to the local hook server with the bearer token, prints any approval decision JSON to stdout, and exits cleanly with non-blocking fallback if PulseCode desktop is not running.
3. **Hook Manager, Capability Gating & Hook Doctor (Settings → Agent Island → External CLIs):**
   - **Initial Tier-1 adapters (capability-gated) *(engineer's call)*:** Claude Code (`~/.claude/settings.json` hooks), Codex CLI, OpenCode plugin, and Gemini CLI (preserving all user-defined existing hooks with atomic write + backup). Each adapter declares explicit capability flags (`supportsBlockingApprovals`, `supportsQuestions`, `supportsQuickReply`). CLIs that expose native synchronous blocking permission hooks (e.g., Claude Code) render interactive Allow/Deny cards in the Island; CLIs that only emit lifecycle/notification events degrade cleanly to live status/completion monitoring + `Focus Terminal` / `Import into PulseCode` (no brittle PTY scraping).
   - **Opt-in only:** Never auto-modifies external CLI configs without explicit user click ("Install Hook" / "Uninstall Hook").
   - **Hook Doctor diagnostics:** Checks executable bridge availability, hook server listening status, per-CLI installed hook health and capability tier, and WSL interop status on Windows.
4. **Unified Feed + Actions:**
   - External CLI sessions merge into the same `IslandSnapshot` with an `External CLI` badge (distinguished from PulseCode-hosted sessions) and reuse the exact same `ApprovalCard` / `HoverSessionList` UI.
   - Clicking an external session offers: `Focus Terminal` (best-effort PID/window raise on Windows/macOS) or `Import into PulseCode` (reusing `src-tauri/src/external_sessions/`).

---

## 8. Security, Privacy & Stability Checklist

- **No telemetry:** Zero external network calls or analytics added.
- **No payload logging:** Tool arguments, prompts, and file paths are never written to production logs.
- **Strict loopback + bearer auth (Phase 3):** Prevents other local processes or browser CSRF from injecting fake approvals or spoofing CLI hook events.
- **Windows file-handle safety:** Any staged drop-shelf temp files close handles before delete and clean up on dismiss/quit.
- **Graceful failure:** If the Island window fails to create (e.g., broken WebView2 or headless environment), PulseCode logs a warning and continues normal desktop operation with zero impact on workspace windows.
- **Zero regression on existing features:** macOS `quick_composer` and `pulse_agent_chat` remain untouched in Phase 1; shortcut conflict handling in Phase 2 is explicit and non-destructive.

---

## 9. Testing & Verification Strategy

- **Pure TypeScript unit tests (root Vitest via `npm run check:web`):**
  - `islandInteraction.test.ts` — all state transitions (`hidden`/`micro`/`compact`/`expanded`), Quiet vs Persistent mode, progressive `Esc` + silence window, wake silence, smart focus suppression.
  - `energyPolicy.test.ts` — adaptive polling interval and FPS scaling across active/idle/quiet states.
  - `workspaceBridge.test.ts` — snapshot derivation from `AttentionQueue`, multi-workspace merging, truncation limits, action dispatch & ack handling.
  - Phase 2: drop-shelf validation (file count & 20 MiB cap), shortcut conflict resolution.
- **Rust unit & integration tests (`cargo test`):**
  - `display_controller.rs` — state serialization, blocking force-visible, peek cooldown, `Esc` silence duration.
  - `agent_island/mod.rs` — multi-workspace snapshot aggregation, workspace-closed cleanup, action routing to owning `windowLabel`, `is_workspace_window("agent-island") == false`.
  - Phase 3: `hook_server.rs` — bearer token rejection, oversize payload rejection, blocking permission round-trip (allow, deny, timeout fallback), hook config JSON merge preserving existing user hooks.
- **Manual verification matrix (per phase, Windows primary + macOS):**
  1. Alt+Tab to browser/VS Code while an agent runs → compact pill updates live without stealing focus.
  2. Click browser tabs directly adjacent to the pill → click-through works cleanly (no swallowed clicks).
  3. Trigger tool approval & clarifying question while in another app → Island auto-expands, `Allow`/`Deny`/`Answer` resolves the turn in PulseCode immediately.
  4. Same approval while focused inside that PulseCode conversation → smart suppression prevents popup spam.
  5. Plug/unplug or change display scaling (100% ↔ 150%) → Island re-centers cleanly with no clipped WebView2 hit-box.
  6. Phase 2: Drag file from Explorer onto Island → attaches to active session; press global shortcut from browser → Quick Prompt launches session in background.
  7. Phase 3: Run `claude` in Windows Terminal with hook installed → permission prompt appears in Island, Allow executes command; close PulseCode → CLI continues working normally in terminal.

---

## 10. Explicit Builder Latitude (Left to Implementation Plan)

The builder may decide without re-asking:
- Exact CSS tokens, pill corner radii, SVG/clip-path geometry, and animation keyframes (must match PulseCode's existing appearance tokens and theme variables from `src/features/settings/model/appearance.ts`).
- Exact throttle intervals within 100–200ms for workspace-to-Rust snapshot publishing.
- Whether `agent_island` state hub uses `tokio::sync::RwLock` or `std::sync::Mutex` (keeping lock holds short and never awaiting across locks).
- Internal React component decomposition inside `src/features/island/ui/`.
- Exact port persistence strategy for Phase 3 hook server (ephemeral port written to owner-only state file vs fixed default port with fallback).
