import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  GitBranch,
  Lock,
  Network,
  Server,
  Terminal,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "Docs — PulseCode",
  description:
    "Documentation for PulseCode: daemon service modes, .monocode/hooks.json lifecycle hooks, SSH remote tunnels, E2EE relay, and sub-agent DAG orchestration.",
};

const DOC_SECTIONS = [
  {
    id: "daemon-modes",
    title: "1. Dual-Mode Daemon Lifetime",
    Icon: Server,
    summary:
      "PulseCode runs a local Rust daemon (monocode-daemon) for PTYs, file trees, SQLite WAL state, and remote/web pairing.",
    code: `# GUI-scoped default (auto-exits when Tauri GUI closes)
monocode-daemon --gui-pid <pid>

# Always-On Background Service Mode (persists across GUI restarts)
monocode-daemon --service --bind 127.0.0.1:8787`,
    notes: [
      "GUI-scoped mode keeps resource usage zero when you close PulseCode.",
      "Service mode writes daemon-lock.json so both Tauri and GPUI attach automatically.",
    ],
  },
  {
    id: "worktree-hooks",
    title: "2. Lifecycle Hooks (.monocode/hooks.json)",
    Icon: GitBranch,
    summary:
      "Run deterministic repo scripts around Git worktrees and agent turns with SHA-256 trust verification.",
    code: `{
  "hooks": {
    "worktree_create": ["bun install --frozen-lockfile"],
    "pre_turn": ["cargo check --quiet"],
    "post_turn": ["cargo fmt --check"],
    "worktree_remove": ["git status --short"]
  }
}`,
    notes: [
      "Supported phases: worktree_create, worktree_remove, pre_turn, post_turn.",
      "Config changes are hashed (SHA-256) and require explicit trust approval before execution.",
    ],
  },
  {
    id: "ssh-remote",
    title: "3. Headless SSH Remote Mode",
    Icon: Terminal,
    summary:
      "Connect to remote Linux or cloud devboxes over SSH tunnels with safe workspace path mapping and 512 KB PTY replay rings.",
    code: `# RPC flow handled by PulseCode Desktop & Daemon
daemon_remote_attach(target, localRoot, remoteRoot)
-> paths.resolve / fs.listDir / fs.readDocument / pty.spawn`,
    notes: [
      "Path traversal protection guards every mapped path between local and remote roots.",
      "Tunnels automatically clean up on daemon shutdown.",
    ],
  },
  {
    id: "e2ee-relay",
    title: "4. Zero-Knowledge E2EE Relay",
    Icon: Lock,
    summary:
      "Self-host a zero-knowledge WebSocket relay to pair mobile or browser companions using HKDF-SHA256 + AES-256-GCM.",
    code: `# Start standalone zero-knowledge WebSocket relay
monocode-daemon relay --bind 127.0.0.1:8787`,
    notes: [
      "Key derivation uses ring HKDF-SHA256 (monocode-relay-e2ee-v1) + optional P-256 ECDH.",
      "Fully interoperable with browser Web Crypto (crypto.subtle) in the thin React Web UI.",
    ],
  },
  {
    id: "orchestrator",
    title: "5. Sub-Agent DAG Orchestrator",
    Icon: Network,
    summary:
      "Queue multi-step background agent plans with dependency validation, budget caps, and credential environment stripping.",
    code: `{
  "maxTurns": 12,
  "timeoutSecs": 300,
  "maxTokens": 120000
}`,
    notes: [
      "Sensitive environment variables are stripped via CREDENTIAL_ENV_STRIP_LIST.",
      "Live status updates stream over orchestrator.taskUpdated WebSocket events.",
    ],
  },
];

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-transparent text-[var(--color-foreground)]">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-[var(--color-muted-foreground)] transition-colors hover:text-[var(--color-foreground)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Home</span>
        </Link>

        <div className="mt-6 border-b border-[var(--color-border)] pb-8">
          <p className="font-mono text-xs font-medium uppercase tracking-widest text-[var(--color-accent)]">
            Documentation
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-space-grotesk)] text-3xl font-bold tracking-tight sm:text-5xl">
            PulseCode Architecture &amp; CLI Guide
          </h1>
          <p className="mt-3 max-w-2xl text-base text-[var(--color-muted-foreground)]">
            Everything you need to run PulseCode locally, attach to remote SSH devboxes, configure worktree hooks, or host your own E2EE relay.
          </p>

          <div className="mt-6 flex flex-wrap gap-2">
            {DOC_SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] px-3 py-1.5 font-mono text-xs text-[var(--color-subtle-foreground)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-foreground)]"
              >
                {s.title}
              </a>
            ))}
          </div>
        </div>

        <div className="mt-10 space-y-8">
          {DOC_SECTIONS.map(({ id, title, Icon, summary, code, notes }) => (
            <section
              key={id}
              id={id}
              className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)]/85 p-6 backdrop-blur-sm sm:p-8"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] text-[var(--color-accent)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="font-[family-name:var(--font-space-grotesk)] text-xl font-bold text-[var(--color-foreground)] sm:text-2xl">
                  {title}
                </h2>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-[var(--color-muted-foreground)] sm:text-base">
                {summary}
              </p>

              <pre className="mt-5 overflow-x-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-code-bg)] p-4 font-mono text-xs leading-relaxed text-[var(--color-code-fg)]">
                <code>{code}</code>
              </pre>

              <ul className="mt-4 space-y-1.5 text-sm text-[var(--color-subtle-foreground)]">
                {notes.map((note) => (
                  <li key={note} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-accent)]" />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
