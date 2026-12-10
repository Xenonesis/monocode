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
import { GITHUB_REPO_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Docs — PulseCode",
  description:
    "Documentation for PulseCode: daemon service modes, .pulsecode/hooks.json lifecycle hooks, experimental SSH remote host, E2EE relay, and sub-agent DAG orchestration.",
};

const DOC_SECTIONS = [
  {
    id: "daemon-modes",
    title: "1. Dual-Mode Daemon Lifetime",
    Icon: Server,
    summary:
      "PulseCode runs a local Rust daemon (monocode-daemon) that serves the desktop app. By default it binds to 127.0.0.1 on an ephemeral port.",
    code: `# GUI-scoped: exits when the GUI process is gone
monocode-daemon --gui-pid PID

# Always-on service mode
monocode-daemon --service --bind 127.0.0.1 --port 8787`,
    notes: [
      "With --gui-pid, the daemon watches that pid and shuts down when the process is no longer alive.",
      "--service marks service mode; on startup the daemon writes daemon-lock.json (pid, port, wsUrl, token, serviceMode) to its data directory.",
      "Other flags: --port, --data-dir, --token, --token-file. Run monocode-daemon --help for the full list.",
    ],
  },
  {
    id: "worktree-hooks",
    title: "2. Lifecycle Hooks (.pulsecode/hooks.json)",
    Icon: GitBranch,
    summary:
      "Run deterministic repo scripts around Git worktrees and agent turns with SHA-256 trust verification.",
    code: `{
  "worktree_create": "bun install --frozen-lockfile",
  "pre_turn": "cargo check --quiet",
  "post_turn": "cargo fmt --check",
  "worktree_remove": "git status --short"
}`,
    notes: [
      "Supported phases: worktree_create, worktree_remove, pre_turn, post_turn - one command string per phase.",
      "The app also scans .pulsecode/worktree.json, .pulsecode/setup.sh/.ps1, and .pulsecode/teardown.sh/.ps1.",
      "Discovered hook files are hashed with SHA-256 and run only when the stored trusted hash matches - config changes need explicit trust approval.",
    ],
  },
  {
    id: "ssh-remote",
    title: "3. Remote SSH Host (Experimental)",
    Icon: Terminal,
    summary:
      "Experimental: run agent sessions on another machine over SSH. The remote host owns the provider processes and session database - closing the desktop or losing the SSH tunnel does not stop a host session.",
    code: `# Settings → Connections → Add machine (automatic path, packaged hosts only — see notes)
# Manual / development host (docs/remote-access.md):
npm ci
npm run host:build
node build/host/monocode-host.mjs start
node build/host/monocode-host.mjs pair --name "My laptop"

# On your laptop, forward the host loopback port:
ssh -N -L 3774:127.0.0.1:3774 user@your-host
# Settings → Connections → Connect to an existing host by URL:
# http://127.0.0.1:3774  + the device token printed by pair`,
    notes: [
      "Automatic path (requires a packaged host archive + .sha256 for the exact desktop version and remote architecture; packaged hosts ship from release v0.5.0 onward): Add machine downloads the matching host package, verifies its checksum, installs a background service, pairs this desktop, and opens a private SSH forward on a temporary loopback port. The current v0.1.2 release publishes no packaged host archives, so use the manual setup below instead.",
      "Manual setup (docs/remote-access.md:42-69): on the host, use Node.js 24 or newer, run npm ci and npm run host:build from a MonoCode checkout, then start the host and pair (the commands above). pair prints a device ID and token — create a separate credential per desktop; tokens grant control of the host as its OS user.",
      "Then open the SSH tunnel from your laptop (ssh -N -L 3774:127.0.0.1:3774 user@your-host) and, in Settings → Connections → Connect to an existing host by URL, enter http://127.0.0.1:3774 and the device token. The host binds only to 127.0.0.1:3774.",
      "Not available in remote projects yet: @ file mentions, operator mode, terminals, worktree deletion, and skills or slash commands other than /plan and /compact.",
    ],
  },
  {
    id: "e2ee-relay",
    title: "4. Zero-Knowledge E2EE Relay",
    Icon: Lock,
    summary:
      "Self-host a zero-knowledge WebSocket relay to pair a browser companion using HKDF-SHA256 + AES-256-GCM. The mobile app does not use the relay - it connects directly to the desktop over QUIC/mTLS.",
    code: `# Start the standalone zero-knowledge WebSocket relay
monocode-daemon relay --bind 127.0.0.1:8787`,
    notes: [
      "Both endpoints derive the session key from the pairing secret with HKDF-SHA256 (info monocode-relay-e2ee-v1) and encrypt with AES-256-GCM — no separate key-exchange step is negotiated in the live pairing flow.",
      "The companion client (src/platform/daemon/relayClient.ts) uses Web Crypto SubtleCrypto and is wire-compatible with the daemon relay code.",
      "Mobile (invite-only iPhone beta) pairs directly with the desktop over QUIC and mutually authenticated TLS 1.3, not through this relay - see mobile/README.md.",
    ],
  },
  {
    id: "orchestrator",
    title: "5. Sub-Agent DAG Orchestrator",
    Icon: Network,
    summary:
      "Queue multi-step background agent plans with dependency validation, budget caps, and a credential-isolation flag.",
    code: `{
  "maxTurns": 24,
  "timeoutSecs": 900,
  "maxTokens": 500000
}`,
    notes: [
      "Budget caps shown at their defaults: maxTurns 24, timeoutSecs 900, maxTokens 500000.",
      "Queued tasks record an isolateCredentials flag (default on). The flag is recorded only and is not yet enforced — no env-removal call sites use it, so worker environments are not stripped of credentials.",
      "Live status updates stream over orchestrator.taskUpdated notifications.",
    ],
  },
];

const DOC_LINKS = [
  { label: "Providers", href: `${GITHUB_REPO_URL}/blob/main/docs/providers.md` },
  { label: "Install", href: `${GITHUB_REPO_URL}/blob/main/docs/install.md` },
  { label: "Remote access", href: `${GITHUB_REPO_URL}/blob/main/docs/remote-access.md` },
  { label: "Agent access", href: `${GITHUB_REPO_URL}/blob/main/docs/agent-access.md` },
];

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-transparent text-[var(--color-foreground)]">
      <Navbar />

      <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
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
            Everything you need to run PulseCode locally, connect an experimental remote SSH host, configure worktree hooks, or host your own E2EE relay.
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

              <pre
                tabIndex={0}
                role="region"
                aria-label={`Code example: ${title}`}
                className="mt-5 overflow-x-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-code-bg)] p-4 font-mono text-xs leading-relaxed text-[var(--color-code-fg)]">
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

        <section
          aria-label="Further reading"
          className="mt-8 rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)]/85 p-6 backdrop-blur-sm sm:p-8"
        >
          <h2 className="font-[family-name:var(--font-space-grotesk)] text-xl font-bold text-[var(--color-foreground)]">
            Further reading
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {DOC_LINKS.map((d) => (
              <li key={d.href}>
                <a
                  href={d.href}
                  className="inline-block rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-1.5 font-mono text-xs text-[var(--color-subtle-foreground)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-foreground)]"
                >{d.label}</a>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
