# PulseCode CLI & MCP Guide for External Harnesses

`pulsecode-cli` lets external agents (Claude Code, Codex, Antigravity, Pi, or scripts) start, monitor, coordinate, and hand off coding-agent sessions inside a running PulseCode daemon.

Every CLI command prints one JSON line (`{"ok":true,"result":...}` or `{"ok":false,"error":...}`). Exit code `0` means `ok: true`.

## Commands

| Command | Purpose |
|---|---|
| `pulsecode-cli status` | Check daemon health |
| `pulsecode-cli models list` | List available harness providers, models, and permission modes |
| `pulsecode-cli sessions list` | List project sessions |
| `pulsecode-cli sessions read <id>` | Read a session transcript |
| `pulsecode-cli sessions start --prompt "<text>" [--provider P] [--model M] [--project-id ID \| --cwd PATH] [--worktree-cwd PATH] [--runtime-mode MODE]` | Start a new harness session |
| `pulsecode-cli sessions send <id> "<text>"` | Send a follow-up message |
| `pulsecode-cli sessions wait <id> [--timeout SECS] [--interval MS]` | Wait until a session is `idle`, `blocked`, `stopped`, or `error` |
| `pulsecode-cli sessions stop <id>` | Stop the active turn in a session |
| `pulsecode-cli sessions archive <id>` | Archive a session (keeps its worktree) |
| `pulsecode-cli sessions delete <id>` | Delete a session (local CLI only) |
| `pulsecode-cli sessions handoff <id> --provider <P> [--model M] [--prompt "<text>"] [--worktree-cwd PATH]` | Hand off recent context to a new session on another harness |
| `pulsecode-cli worktrees list [--cwd PATH]` | List Git working copies |
| `pulsecode-cli worktrees create <branch> [--cwd PATH] [--base REF] [--existing]` | Create a Git worktree |
| `pulsecode-cli approvals list` | List Pulse tasks waiting for approval or input |
| `pulsecode-cli approvals respond <id> <request> allow\|deny` | Respond to a blocked Pulse approval |
| `pulsecode-cli preview open <url>` | Open the embedded App Preview |
| `pulsecode-cli mcp` | Run the MCP stdio server |

## Typical Multi-Harness Workflow

```bash
# 1. Confirm daemon health and available providers
pulsecode-cli status
pulsecode-cli models list

# 2. Optionally create a dedicated worktree
pulsecode-cli worktrees create feature/auth --cwd /path/to/repo --base HEAD

# 3. Start a harness session and wait for it to settle
pulsecode-cli sessions start --provider codex --prompt "Implement the auth middleware" --cwd /path/to/repo
pulsecode-cli sessions wait <session-id> --timeout 180

# 4. Read the result or hand off to another harness for review
pulsecode-cli sessions read <session-id>
pulsecode-cli sessions handoff <session-id> --provider claude --prompt "Review the changes and run tests"
```

## MCP Server

Add `pulsecode-cli mcp` as a stdio MCP server in any MCP-capable harness to expose:
- `pulsecode_status`, `pulsecode_models_list`
- `pulsecode_sessions_list`, `pulsecode_sessions_read`, `pulsecode_sessions_start`, `pulsecode_sessions_send`, `pulsecode_sessions_wait`, `pulsecode_sessions_stop`, `pulsecode_sessions_archive`, `pulsecode_sessions_handoff`
- `pulsecode_worktrees_list`, `pulsecode_worktrees_create`
- `pulsecode_approvals_list`, `pulsecode_approvals_respond`
- `pulsecode_preview_open`

Destructive session deletion (`sessions delete`) is intentionally kept local-CLI only and is not exposed via MCP or remote channels.
