import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Sparkles } from "lucide-react";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "Changelog — PulseCode",
  description:
    "Latest releases, milestones, and architecture updates for PulseCode Desktop, Daemon, and Native GPUI.",
};

type Release = {
  version: string;
  tag: string;
  date: string;
  highlights: string[];
  links?: { label: string; href: string }[];
};

const RELEASES: Release[] = [
  {
    version: "v0.1.4 — Silent Auto-Updater, Android APK QR & Post-Update Version Comparison",
    tag: "Latest",
    date: "2026-12-11",
    highlights: [
      "Added silent background auto-checking and downloading for signed Windows desktop updates with one-click Restart to update actions and a dedicated Update Dialog.",
      "Added Android companion APK update resolution and scannable QR code modals inside Mobile Settings and the Update Dialog.",
      "Added automatic post-update What's New comparison dialog showing Major and Minor changes between your previous version and current version (0.1.1+).",
    ],
    links: [
      {
        label: "v0.1.3 Windows .exe",
        href: "https://github.com/Xenonesis/monocode/releases/download/v0.1.3/PulseCode_0.1.3_x64-setup.exe",
      },
      {
        label: "v0.1.3 Release Notes",
        href: "https://github.com/Xenonesis/monocode/releases/tag/v0.1.3",
      },
    ],
  },
  {
    version: "v0.1.3 — Pulse Orchestration v2, Embedded Preview Picker & Android APK",
    tag: "Release",
    date: "2026-12-11",
    highlights: [
      "Added Pulse CLI and headless monocode-daemon supervisor JSON-RPC methods (pulses.spawn, pulses.gate, pulses.await, pulses.list, system.health) synchronized across desktop GUI and daemon.",
      "Added Embedded App Preview pane with Design Mode element inspection and structured ElementContextPill composer attachments.",
      "Added Android companion APK build alongside zero-knowledge E2EE web relay and daemon companion serving.",
    ],
    links: [
      {
        label: "v0.1.3 Windows .exe",
        href: "https://github.com/Xenonesis/monocode/releases/download/v0.1.3/PulseCode_0.1.3_x64-setup.exe",
      },
      {
        label: "v0.1.3 Release Notes",
        href: "https://github.com/Xenonesis/monocode/releases/tag/v0.1.3",
      },
    ],
  },
  {
    version: "v0.1.2 — Voice Whisper Fallback, Quick Composer & Signed Auto-Updater",
    tag: "Release",
    date: "2026-12-10",
    highlights: [
      "Added a voice dictation engine selector (Auto vs Whisper), a speech language selector (English US, English India, Hindi/Hinglish hi-IN, System default), and Whisper/Groq/local whisper.cpp endpoint fallback in Settings.",
      "Added VoicePill voice dictation and the animated EffortSlider (“Faster -> Smarter”) inside Quick Composer & QuickModelSelector.",
      "Fixed signed NSIS .exe.sig generation and latest.json updater feed generation in the Windows release workflow.",
      "Fixed the SidebarRename compact rail assertion for “current pulse”, a Rust 1.100 clippy::chunks_exact_to_as_chunks lint in provider discovery, and remaining MonoCode UI strings.",
    ],
  },
  {
    version: "v0.1.1 — Pulses Starburst Rebrand & Provider Discovery",
    tag: "Release",
    date: "2026-12-09",
    highlights: [
      "Renamed autonomous workers to Pulses with custom Living Core Starburst iconography.",
      "Fixed global Windows binary and model discovery for Pi, omp, and Antigravity (npm / bun wrappers and PowerShell helpers).",
      "Added expandable dynamic ThoughtLine reasoning steps, live VoicePill Windows STT dictation, and EffortSlider.",
    ],
  },
  {
    version: "v0.1.0 — Initial PulseCode Release (Phases 1–4)",
    tag: "Archive",
    date: "2026-12-08",
    highlights: [
      "Unified SQLite WAL storage (kv_preferences, work_item_board_state, sessions, notes), including a one-time .bak-guarded merge of the legacy GPUI store into the unified database.",
      "Native Rust GPUI daemon bridge (daemon_bridge) for discovering live monocode-daemon instances via daemon-lock.json.",
      "Lifecycle Hooks SDK (.pulsecode/hooks.json) with SHA-256 trust verification across pre_turn, post_turn, worktree_create, and worktree_remove.",
      "Background sub-agent DAG orchestrator with budget caps (maxTurns, timeoutSecs, maxTokens) and a credential-isolation flag (isolate_credentials, recorded only — not yet enforced).",
      "Zero-knowledge E2EE WebSocket relay (monocode-daemon relay) using a session key derived from the pairing secret with HKDF-SHA256 + AES-256-GCM, matching the browser Web Crypto API.",
      "Browser companion client (relayClient.ts) wire-compatible with the daemon relay, using Web Crypto SubtleCrypto.",
      "Experimental SSH remote host mode: sessions run on another machine, which owns the provider processes and session database.",
      "Dual-mode daemon launcher: GUI-scoped (--gui-pid) and always-on service mode (--service).",
    ],
  },
  {
    version: "v0.16.0 — Upstream MonoCode Legacy Base (iPhone Beta & Sidebar)",
    tag: "Legacy",
    date: "2026-10-19",
    highlights: [
      "Pair an iPhone from Settings → Connections → Your phones to browse projects and conversations, start and continue sessions, follow streamed replies, stop responses, and view code changes. The iPhone companion is currently an invite-only TestFlight beta.",
      "Swipe between projects in the new sidebar, with keyboard-accessible context menus for Project and Inbox actions.",
      "The new sidebar keeps Open project and Settings available before a project is selected, and phone connections on Windows accept both IPv4 and IPv6.",
    ],
  },
  {
    version: "v0.16.0-preview.14 — PulseCode Native (GPUI) Experimental Preview",
    tag: "Preview",
    date: "Pre-release",
    highlights: [
      "Experimental Rust + GPUI native preview builds; macOS is the primary verified preview target, while Linux and Windows packages still need broader runtime testing.",
      "React/Tauri remains the production app. The native preview uses the existing MonoCode database and stores its own preferences separately.",
      "Eleven providers have discovery, model selection, and native transports in source; live coverage varies by provider and platform — see the preview limitations.",
    ],
  },
];

export default function ChangelogPage() {
  return (
    <div className="min-h-screen bg-transparent text-[var(--color-foreground)]">
      <Navbar />

      <main id="main" tabIndex={-1} className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-[var(--color-muted-foreground)] transition-colors hover:text-[var(--color-foreground)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Home</span>
        </Link>

        <div className="mt-6 border-b border-[var(--color-border)] pb-8">
          <p className="font-mono text-xs font-medium uppercase tracking-widest text-[var(--color-accent)]">
            Release Notes
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-space-grotesk)] text-3xl font-bold tracking-tight sm:text-5xl">
            Changelog
          </h1>
          <p className="mt-3 text-base text-[var(--color-muted-foreground)]">
            Track major updates across PulseCode Tauri Desktop, the Rust Daemon, Web Companion, and GPUI Native preview.
          </p>
        </div>

        <div className="mt-10 space-y-8">
          {RELEASES.map((release) => (
            <article
              key={release.version}
              className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)]/85 p-6 backdrop-blur-sm sm:p-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Sparkles className="h-5 w-5 text-[var(--color-accent)]" aria-hidden="true" />
                  <h2 className="font-[family-name:var(--font-space-grotesk)] text-xl font-bold text-[var(--color-foreground)] sm:text-2xl">
                    {release.version}
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-[var(--color-accent)]/40 bg-[var(--color-accent)]/10 px-2.5 py-0.5 font-mono text-xs text-[var(--color-accent)]">
                    {release.tag}
                  </span>
                  <span className="font-mono text-xs text-[var(--color-muted-foreground)]">
                    {release.date}
                  </span>
                </div>
              </div>

              <ul className="mt-6 space-y-3 text-sm leading-relaxed text-[var(--color-subtle-foreground)]">
                {release.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-accent)]"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              {release.links ? (
                <ul className="mt-6 flex flex-wrap gap-2">
                  {release.links.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-1.5 font-mono text-xs text-[var(--color-subtle-foreground)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-foreground)]"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
