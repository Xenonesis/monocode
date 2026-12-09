import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Sparkles } from "lucide-react";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "Changelog — PulseCode",
  description:
    "Latest releases, milestones, and architecture updates for PulseCode Desktop, Daemon, and Native GPUI.",
};

const RELEASES = [
  {
    version: "v0.1.2 — Voice Whisper Fallback, QuickComposer Parity & Signed Auto-Updater",
    tag: "Latest",
    date: "December 2026",
    highlights: [
      "Added Whisper API / Groq / local whisper.cpp fallback and selectable speech language (including English US/India & Hindi/Hinglish) under Settings → Chat → Voice dictation.",
      "Added VoicePill dictation and animated EffortSlider ('Faster -> Smarter') to Quick Composer & QuickModelSelector.",
      "Unified Starburst PulseCodeLogo marks across transcript CLI rows, UpdateRailCard, Floating Pulse loader, and native menus/checkpoints.",
      "Fixed GitHub Actions Windows auto-signing (.exe.sig + latest.json updater feed), CI compact rail assertions, and Rust 1.100 Clippy checks.",
    ],
  },
  {
    version: "v0.1.1 — Pulses Starburst Rebrand & Provider Discovery",
    tag: "Release",
    date: "December 2026",
    highlights: [
      "Renamed autonomous cross-project workers to Pulses with custom Living Core Starburst icons.",
      "Fixed global Windows binary & model catalog discovery for Pi, omp, and Antigravity (including npm/bun global wrappers and PowerShell script probes).",
      "Added expandable ThoughtLine dynamic step traces, VoicePill live Windows speech dictation, and EffortSlider.",
    ],
  },
  {
    version: "v0.1.0 — Initial PulseCode Release (Phases 1–4)",
    tag: "Archive",
    date: "December 2026",
    highlights: [
      "Unified SQLite WAL storage migration (kv_preferences, work_item_board_state, sessions, notes) with automatic .bak safety backup.",
      "Native Rust GPUI daemon bridge (daemon_bridge) for auto-discovering live daemon-lock.json instances.",
      "Lifecycle Hooks SDK (.monocode/hooks.json) with SHA-256 trust verification across pre_turn, post_turn, worktree_create, and worktree_remove.",
      "Background Sub-Agent DAG Orchestrator with budget caps (maxTurns, timeoutSecs, maxTokens) and credential env stripping.",
      "Zero-knowledge E2EE WebSocket relay (monocode-daemon relay) using HKDF-SHA256 + AES-256-GCM interoperable with browser Web Crypto.",
      "Thin React 19 Web UI parity over Daemon WebSocket transport (fs, pty, clipboard, platform).",
      "Headless SSH Remote Daemon mode with path traversal protection and 512 KB PTY replay rings.",
      "Memory-diet Tauri 2 desktop optimizations + dual-mode GUI-scoped and Always-On Service daemon launcher.",
    ],
  },
  {
    version: "v0.16.0-preview.14 — PulseCode Native (GPUI)",
    tag: "Preview",
    date: "Pre-release",
    highlights: [
      "Experimental Rust + GPUI native desktop builds for macOS (Apple Silicon & Intel), Linux, and Windows.",
      "Shared workspace model supporting Claude Code, Codex, Cursor, Grok Build, OpenCode, Antigravity, Pi, and Devin.",
    ],
  },
];

export default function ChangelogPage() {
  return (
    <div className="min-h-screen bg-transparent text-[var(--color-foreground)]">
      <Navbar />

      <main className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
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
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
