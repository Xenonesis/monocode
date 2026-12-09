import {
  Cpu,
  GitBranch,
  Layers,
  Lock,
  Network,
  TerminalSquare,
} from "lucide-react";

const BENTO_CARDS = [
  {
    title: "Multi-Agent Split Panes",
    badge: "Zero Token Markup",
    description:
      "Run Claude Code, Codex, Cursor, Antigravity, OpenCode, Pi, Grok Build, and Devin side by side using your existing subscriptions.",
    Icon: Layers,
    span: "lg:col-span-2",
    snippet: "tabs: [claude-code, codex, antigravity] · parallel PTYs",
  },
  {
    title: "Git Worktrees + Lifecycle Hooks",
    badge: ".monocode/hooks.json",
    description:
      "Isolate every agent task in its own Git worktree with SHA-256 verified pre_turn, post_turn, worktree_create, and worktree_remove hooks.",
    Icon: GitBranch,
    span: "lg:col-span-1",
    snippet: "hooks: pre_turn -> post_turn -> verified",
  },
  {
    title: "Headless SSH Remote Daemon",
    badge: "monocode-daemon",
    description:
      "Attach to remote Linux or cloud servers over SSH tunnels with safe path mapping, live PTY replay rings, and zero-copy file operations.",
    Icon: TerminalSquare,
    span: "lg:col-span-1",
    snippet: "ssh tunnel -> remote PTY + fs.readDocument",
  },
  {
    title: "Zero-Knowledge E2EE Relay",
    badge: "AES-256-GCM",
    description:
      "Pair your mobile or thin React web companion to your desktop daemon through a self-hostable WebSocket relay with HKDF-SHA256 + P-256 keys.",
    Icon: Lock,
    span: "lg:col-span-2",
    snippet: "monocode-daemon relay --bind 127.0.0.1:8787",
  },
  {
    title: "Sub-Agent DAG Orchestrator",
    badge: "Budget Capped",
    description:
      "Enqueue multi-step background agent plans with dependency DAGs, credential env stripping, and strict maxTurns, timeoutSecs, and maxTokens limits.",
    Icon: Network,
    span: "lg:col-span-2",
    snippet: "orchestrator.enqueue(plan) · live status stream",
  },
  {
    title: "Unified SQLite WAL + GPUI",
    badge: "Tauri 2 & Native",
    description:
      "Share sessions, notes, preferences, and Kanban board state across Tauri 2, Web Companion, and the experimental Rust GPUI native app.",
    Icon: Cpu,
    span: "lg:col-span-1",
    snippet: "pulsecode.db · WAL mode + .bak safe migration",
  },
];

export function BentoShowcase() {
  return (
    <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
      <div className="max-w-2xl">
        <p className="font-mono text-xs font-medium uppercase tracking-widest text-[var(--color-accent)]">
          Core Capabilities
        </p>
        <h2 className="mt-2 font-[family-name:var(--font-space-grotesk)] text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">
          Built for parallel AI coding workflows
        </h2>
        <p className="mt-3 text-base leading-relaxed text-[var(--color-muted-foreground)]">
          Every pane, worktree, and background daemon is engineered to keep multiple coding agents fast, isolated, and observable.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {BENTO_CARDS.map(({ title, badge, description, Icon, span, snippet }) => (
          <article
            key={title}
            className={`group flex flex-col justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)]/85 p-6 backdrop-blur-sm transition-colors duration-200 hover:border-[var(--color-border-strong)] ${span}`}
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] text-[var(--color-accent)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-background)] px-2.5 py-1 font-mono text-xs text-[var(--color-muted-foreground)]">
                  {badge}
                </span>
              </div>

              <h3 className="mt-5 font-[family-name:var(--font-space-grotesk)] text-xl font-semibold text-[var(--color-foreground)]">
                {title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--color-muted-foreground)]">
                {description}
              </p>
            </div>

            <div className="mt-6 rounded-lg border border-[var(--color-border)]/80 bg-[var(--color-code-bg)] px-3 py-2 font-mono text-xs text-[var(--color-subtle-foreground)]">
              {snippet}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
