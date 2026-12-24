# PulseCode Harness Sessions (Orca-style Control & Handoff) — Design

## Intent & Why

Users want to run, monitor, coordinate, and hand off coding-agent harness sessions (Claude, Codex, Pi, Antigravity, etc.) through PulseCode the same way Orca manages harness sessions — from **both**:
1. **External harnesses / terminals** driving PulseCode via CLI & MCP.
2. **Inside PulseCode's UI** via one-click handoff / spawn on another harness (in the current checkout or a new worktree).

PulseCode already has the foundation:
- `crates/pulsecode-cli` (`args.rs`, `commands.rs`, `mcp.rs`) talking JSON-RPC to `pulsecode-daemon` (`status`, `sessions list/read/send`, `worktrees list/create`, `approvals list/respond`, `preview open`, `mcp`, raw `call`).
- `crates/pulsecode-daemon` (`lib.rs`, `companion_router.rs`, `relay_client.rs`) with `sessions.list`, `sessions.get`, `conversation.read`, `conversation.older`, `conversation.send`, `session.start`.
- In-app `/operator` access (`docs/agent-access.md`, `src/features/agent-app/model/appAccessContext.ts`).

The gap is **first-class lifecycle parity** in `pulsecode-cli` + MCP, a **bundled skill/guide** so external harnesses know how to use it, and a **UI handoff/spawn action** so users don't have to type `/operator` prompts by hand.

## Goals

- External harnesses (Claude Code, Codex, Antigravity, Pi, etc.) can list models, start sessions (current checkout or new worktree), read output, wait until idle/blocked, send follow-ups, draft unsent prompts, stop/archive/delete sessions, and hand off context between harnesses via `pulsecode-cli` and MCP.
- Inside PulseCode desktop UI, a session header/toolbar action lets users **Handoff / Spawn on another harness** (pick provider/model, current checkout vs new worktree, optional prompt edit, split or switch).
- Zero new architecture or duplicate session state — everything routes through the existing `pulsecode-daemon` RPC and `/operator` session model.

## Non-Goals & Anti-Goals

- Do **not** build a raw PTY multiplexer or replace PulseCode's structured conversation/session engine with managed CLI terminal scraping (that's Approach C).
- Do **not** break existing `pulsecode-cli` commands, MCP tool names, or `/operator` scoping rules.
- Do **not** let external callers bypass existing approval/permission guards or stop/delete the caller's own session, Pulse chats, or orchestration workers.
- Do **not** mix this work into the in-flight `v0.2.10` release commit/tag.

## Constraints

- Repo public-copy rules (`AGENTS.md`): never mention legacy brand names or rebrand wording in shipped copy/docs.
- Reuse existing daemon handlers and `companion_router.rs` forwarding where they exist.
- All CLI output remains a single JSON line (`{ok, result}` / `{ok, error}`); exit code `0` means `ok: true`.
- `pulsecode-cli` remains a thin client with no heavy new dependencies.

## Approaches Considered

1. **Approach A — Daemon-First CLI + MCP + In-App Handoff (Chosen)**
   - Extend `pulsecode-cli` + `mcp.rs` + daemon RPC routing, add a `pulsecode-cli` skill/guide, and add a lightweight UI Handoff/Spawn dialog backed by `session.start` + `conversation.read`.
   - *Trade-off:* Cleanest, builds directly on existing code, covers both external and in-app workflows without a rewrite.
2. **Approach B — CLI + MCP Wrapper Only (No UI)**
   - Faster, but leaves in-app cross-harness handoff dependent on typing `/operator` prompts.
3. **Approach C — Direct PTY/Terminal Multiplexer Layer**
   - Full Orca-style managed PTY per CLI. Heavy rewrite, duplicates PulseCode's existing structured session architecture.

## Design (Approach A)

### 1. Daemon RPC Additions (`crates/pulsecode-daemon`)

Ensure these methods are routed and allowlisted cleanly (reusing existing GUI-forwarded/operator handlers wherever possible):
- `models.list` — available providers, models, and permission modes.
- `session.start` — already exists; support optional `worktreeCwd`, `provider`, `model`, `runtimeMode`, `placement` (`"right"` / `"down"` / tab), `draft`, `reveal`.
- `sessions.stop` / `sessions.archive` / `sessions.delete` — forward to GUI session lifecycle handlers with safety guards (no self-target, no Pulse/worker hijack).
- `conversation.draft` — save unsent draft text into a session without starting a turn.
- `sessions.wait` — poll/watch until a session reaches `idle`, `blocked` (approval/question), or `failed`, or `--timeout` expires (implemented client-side in `pulsecode-cli` over `sessions.get` + `conversation.read` if simpler, avoiding long-held daemon sockets).

> Builder note: check `src-tauri/src/mobile_access.rs` and `crates/pulsecode-daemon/src/relay_client.rs` so remote/mobile allowlists are only widened for methods explicitly intended for remote use (do not accidentally expose `sessions.delete` over unrequested channels).

### 2. CLI Commands (`crates/pulsecode-cli/src/args.rs`)

Keep all existing commands untouched, add:
- `models list`
- `sessions start --prompt <text> [--provider P] [--model M] [--cwd PATH] [--worktree BRANCH] [--draft] [--reveal]`
- `sessions wait <id> [--timeout SECS] [--interval MS]` (returns latest status + tail of conversation when idle/blocked/error)
- `sessions draft <id> <text>`
- `sessions stop <id>`
- `sessions archive <id>`
- `sessions delete <id>`
- `sessions handoff <id> --provider <P> [--model M] [--prompt TEXT] [--worktree BRANCH] [--cwd PATH] [--draft] [--reveal]`
  - Reads compact summary/recent exchanges from `<id>` via `conversation.read`, builds a clean handoff prompt (including source session ID + optional user note), and starts a new session on `--provider` via `session.start`.

### 3. MCP Tools (`crates/pulsecode-cli/src/mcp.rs`)

Keep all 8 existing tools, add:
- `pulsecode_models_list`
- `pulsecode_sessions_start`
- `pulsecode_sessions_read` (currently missing from MCP even though CLI has it)
- `pulsecode_sessions_wait`
- `pulsecode_sessions_draft`
- `pulsecode_sessions_stop`
- `pulsecode_sessions_archive`
- `pulsecode_sessions_handoff`

### 4. External Harness Skill / Guide

Add `docs/pulsecode-cli.md` (and optional copyable/installable `SKILL.md` template) showing external harnesses (Antigravity, Claude Code, Codex, etc.) how to:
1. Check `pulsecode-cli status` and `models list`.
2. Create a worktree (`worktrees create`) and launch a harness session (`sessions start`).
3. Wait/monitor (`sessions wait`), read (`sessions read`), send follow-ups (`sessions send`), or hand off (`sessions handoff`).
4. Approve/deny blocked Pulse tasks (`approvals list/respond`).

### 5. In-App UI: "Handoff / Spawn on another harness"

Add a compact modal/popover accessible from the active session header/actions menu (reusing existing `src/features/agent-app/model/sessionConversation.ts` and `session.start` flow):
- **Source:** current session's recent context summary (editable preview).
- **Target harness:** provider + model picker (from existing catalog).
- **Checkout:** Current checkout (default) or New worktree (branch name).
- **Placement:** New tab (default) or Split right / down.
- **Mode:** Send immediately or Save as draft.

## Testing Strategy

- Rust unit tests in `crates/pulsecode-cli` (`args.rs` parsing, `handoff` prompt builder, `wait` loop exit conditions, `mcp.rs` tool schemas & handlers).
- Daemon tests in `crates/pulsecode-daemon` for any newly routed methods (`sessions.stop`, `archive`, `delete`, `models.list`).
- Vitest tests for the desktop handoff prompt builder and target selection helper.
- Manual check: start a Claude/Codex/Pi session from `pulsecode-cli`, wait until idle, read result, hand off to another harness from both CLI and UI.

## What's Left to the Builder

- Exact placement of the Handoff button inside the desktop session header/menu (follow existing icon/toolbar styling).
- Whether `sessions wait` polls every 1s by default (capped to `--timeout`, default 120s).
- Exact wording and truncation cap for the compact handoff context snapshot (reuse existing `conversation.read` caps).
- Copying this approved design doc into `docs/superpowers/specs/2026-12-24-harness-sessions-design.md` **after** `v0.2.10` is tagged and pushed so the release working tree stays clean.
