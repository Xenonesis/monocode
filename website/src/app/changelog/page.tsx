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
    version: "v0.3.5 — Web Companion LAN Crypto, Relay Reliability & Daemon Fixes",
    tag: "Latest",
    date: "2027-01-02",
    highlights: [
      "Added a pure-JS cryptographic fallback (HKDF-SHA-256, AES-256-GCM, and ECDH P-256) so the Web Companion works over plain HTTP LAN addresses while continuing to use native WebCrypto on HTTPS and localhost.",
      "Kept worked-for duration labels right-aligned and unclipped when long model or provider names truncate in the transcript.",
      "Included normalized turns data in headless conversation.read responses so mobile clients render saved conversations reliably when the desktop app is closed.",
      "Routed Relay and WebRTC mobile sessions through the JavaScript transcript with full watch, send, stop, and recovery support, guarded image background hooks on web, and added overwrite confirmation for Web Companion hash pairing links.",
      "Aligned macOS/Linux daemon default data directory lookup with the desktop app directory, included pulsecode-daemon in the Windows build script, preserved full file permission modes across atomic remote writes, allowed valid dot-dot-prefixed filenames at project roots, and fixed pinned website download fallbacks.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.3.5",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.3.5",
      },
    ],
  },
  {
    version: "v0.3.4 — Antigravity Refresh, Preview Guards & Compact Tool Labels",
    tag: "Release",
    date: "2027-01-02",
    highlights: [
      "Added a manual Refresh button inside the Antigravity tab of the model picker with detailed status feedback, error tooltip details, and split probe timeouts (15s initialize / 45s session discovery).",
      "Stripped leading env wrapper flags from shell command labels in the transcript and Dynamic Island pill while preserving raw commands in approval previews.",
      "Added reachability checks before Re-check and toolbar Reload actions in the built-in preview pane, and intercepted browser error URLs to show the clean fallback state without overwriting the current URL.",
      "Increased the top-edge vertical clearance clamp for the floating Android overlay so it stays clear of top-center system call capsules.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.3.4",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.3.4",
      },
    ],
  },
  {
    version: "v0.3.3 — CLI Control Center & Android Live Updates",
    tag: "Release",
    date: "2026-12-30",
    highlights: [
      "Added live CLI status indicators and right-click controls (Call, Stop, Kill, Hide) to the Model Picker rail, plus a header CLI Control Center popover with uptime, PIDs, and Clean idle.",
      "Added Composer @cli quick-call (@codex, @claude, @agy, @cc) and configurable Idle CLI auto-sleep (1m–30m) in Settings.",
      "Upgraded Mobile Companion Dynamic Island to Android 16+ native Live Updates and redesigned the optional system overlay as a draggable side-edge chip with inset-aware bounds.",
      "Polished transcript shell command display, live trail scrollbar, monochrome provider icons, and turn duration alignment.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.3.3",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.3.3",
      },
    ],
  },
  {
    version: "v0.3.2 — Dynamic Island Polish (Desktop & Mobile)",
    tag: "Release",
    date: "2026-12-26",
    highlights: [
      "Refined the desktop Active Agents panel with a single aligned spinning starburst icon when running, cleaner row hierarchy, and clearer action buttons.",
      "Updated desktop and mobile Dynamic Island Quiet/Smart mode to show while agents are running, auto-hide 5 seconds after going idle, and auto-expand whenever user approval or input is needed.",
      "Added the spinning starburst logo and a one-time Android overlay permission prompt to the Mobile Companion.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.3.2",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.3.2",
      },
    ],
  },
  {
    version: "v0.3.1 — Android Dynamic Island & Dependency Updates",
    tag: "Release",
    date: "2026-12-25",
    highlights: [
      "Added a 3-layer Android Dynamic Island to the Mobile Companion: an animated in-app pill, a persistent ongoing live notification, and an optional system-wide floating overlay.",
      "Tap the pill or notification actions to Allow/Deny agent permission prompts, jump between active sessions, or send a Quick Prompt from anywhere on Android.",
      "Added Agent Dynamic Island preferences in mobile Settings with Smart Auto and Always-On modes, per-layer toggles, and a one-tap overlay permission shortcut.",
      "Updated desktop, mobile, website, and Rust workspace dependencies to their latest compatible releases.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.3.1",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.3.1",
      },
    ],
  },
  {
    version: "v0.3.0 — Agent Dynamic Island & External CLI Hook Server",
    tag: "Release",
    date: "2026-12-25",
    highlights: [
      "Added the Agent Dynamic Island: a compact, always-on-top floating pill that monitors active coding agents across applications without stealing focus.",
      "Inline permission approvals expand automatically in the Dynamic Island with Allow, Deny, Deny with note, and Open in PulseCode actions.",
      "Added a File Drop Shelf for staging attachments and a cross-platform Quick Prompt global hotkey to message agents from anywhere.",
      "Added a local loopback External CLI Hook Server and hook-bridge adapter for Claude Code, Codex, Gemini CLI, and OpenCode with one-click setup in Settings.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.3.0",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.3.0",
      },
    ],
  },
  {
    version: "v0.2.11 — Harness Session Control & In-App Handoff",
    tag: "Release",
    date: "2026-12-24",
    highlights: [
      "Extended pulsecode-cli with models list, sessions start, wait, stop, archive, local delete, and cross-harness handoff commands.",
      "Expanded the built-in MCP server from 8 to 15 tools so external harnesses and editors can inspect, start, wait on, stop, archive, and hand off sessions.",
      "Added Handoff Session to Another Harness in the Command Palette with a compact modal for selecting target harness, model, optional worktree path, and editable prompt preview.",
      "Published CLI and MCP reference documentation covering multi-harness session workflows.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.11",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.11",
      },
    ],
  },
  {
    version: "v0.2.10 — Direct P2P Mobile Transport (WebRTC DataChannel)",
    tag: "Release",
    date: "2026-12-24",
    highlights: [
      "Connect mobile and desktop directly over an ordered, reliable WebRTC DataChannel with DTLS certificate fingerprint binding verified inside authenticated E2EE relay signaling.",
      "Automatic transport priority picks LAN QUIC first, then direct P2P WebRTC with an 8-second fallback to the E2EE relay, plus ICE restart support on network changes.",
      "Direct P2P frames use 16 KiB chunked fragmentation/reassembly with backpressure handling so large messages and attachments move without touching relay bandwidth.",
      "Resolves React Native 0.88 ref typing and swipeable prop compatibility errors in the mobile app.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.10",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.10",
      },
    ],
  },
  {
    version: "v0.2.9 — Chunked Mobile Attachments & Relay Diagnostics",
    tag: "Release",
    date: "2026-12-20",
    highlights: [
      "Send large mobile attachments over E2EE relay and QUIC with streaming chunked uploads, capability negotiation, progress reporting, cancel support, retry/resume, and optional SHA-256 verification.",
      "Pre-flight checks derive the exact double-base64 relay frame limit, reject oversized requests before encryption or transmission, and surface post-registration relay errors immediately.",
      "Desktop companion forwards typed errors for attachment RPCs, conversation sends, and session starts directly to the mobile client.",
      "Desktop inline mobile attachment staging enforces the 24 MiB combined base64 ceiling to match the mobile app.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.9",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.9",
      },
    ],
  },
  {
    version: "v0.2.8 — Prompt Optimizer & Dependency Refresh",
    tag: "Release",
    date: "2026-12-19",
    highlights: [
      "Optimize draft prompts from the composer with selectable modes, a shortcut, and settings integration while keeping the original prompt available for review.",
      "Pi provider sessions recover more clearly from startup timeouts and thinking-level mismatches, with recent diagnostics surfaced when Pi does not respond over RPC.",
      "Artifact card deletion now keeps artifact lists intact, and mobile pairing proofs use explicit P-256 identity keys.",
      "Desktop, website, mobile, and Rust stacks move to current releases including Vite 8, TypeScript 7, Expo SDK 58, React Native 0.88, and refreshed networking and storage crates.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.8",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.8",
      },
    ],
  },
  {
    version: "v0.2.7 — Public Roadmap, Pricing & Windows CLI on PATH",
    tag: "Release",
    date: "2026-12-17",
    highlights: [
      "Explore the public roadmap at /roadmap with Now, Next, Later, and Not planned sections, plus a /pricing page that keeps PulseCode free during beta and opens a pilot waitlist.",
      "Discover existing sessions from supported CLI agents, open subagent work in dedicated tabs, and see refreshed provider logos and Pulse starburst visuals.",
      "Compare PulseCode with Orca, Paseo, Emdash, and Conductor, and follow migration guides for Orca, Paseo, and Conductor.",
      "The Windows installer bundles pulsecode-cli.exe, adds its bin directory to your user PATH on install, removes only that entry on uninstall, and preserves long PATH values.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.7",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.7",
      },
    ],
  },
  {
    version: "v0.2.6 — Mobile Approvals, Diagnostics & Policy Fixes",
    tag: "Release",
    date: "2026-12-17",
    highlights: [
      "Approve or deny tool requests from Android notifications with biometric confirmation, and review changed files with inline unified diffs and comments before sending feedback to the session.",
      "Open Settings → Providers → Diagnostics to view app, OS, GPU, and session summaries, copy a redacted report, or export a local diagnostics ZIP. Nothing is uploaded automatically.",
      "Safe, Standard, and Full permission ceilings are now enforced consistently across every supported agent CLI, including project-boundary checks for edits and explicit approval for shell and network access.",
      "Published reproducible Windows x64 benchmarks covering cold start, memory with eight sessions, idle CPU, and installer size.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.6",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.6",
      },
    ],
  },
  {
    version: "v0.2.5 — Offline Licensing & Founder Pro",
    tag: "Release",
    date: "2026-12-16",
    highlights: [
      "Activate signed offline license keys from Settings, with plan, seats, expiry, and a 14-day grace period.",
      "Eligible early installs can claim 12 months of Pro once without an account; existing Free features remain free.",
      "Antigravity and Devin runtime modes now follow the modes each CLI advertises, so Plan, Auto-accept edits, and Full access pick supported modes across CLI versions.",
      "OMP turns recover after transient stream retries, and Pi background subagents settle when a wait reports completion.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.5",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.5",
      },
    ],
  },
  {
    version: "v0.2.4 — Governance, Approval Gates & Richer Previews",
    tag: "Release",
    date: "2026-12-16",
    highlights: [
      "Configure safe, standard, or full permission policies per agent CLI, with every policy decision recorded in an append-only audit log you can verify and export.",
      "Set per-session or per-provider token and cost budgets, with warnings at 80% and a stop before the next turn at 100%.",
      "Pause Pulses before writes, shell actions, or merges with decision gates and restorable checkpoints, and resolve approvals from Microsoft Teams using signed Approve and Deny links.",
      "Expanded syntax highlighting in file previews and refreshed Pulse starburst visuals across desktop and mobile.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.4",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.4",
      },
    ],
  },
  {
    version: "v0.2.3 — Portable Skill Packs",
    tag: "Release",
    date: "2026-12-16",
    highlights: [
      "Export selected agent skills as a ZIP and import them on another machine or teammate workspace.",
      "Preview validates the pack, lists invalid skills, flags name collisions, and imports into Personal or Project scope with an explicit replace option.",
      "Import and export stay local: archived skills are validated and staged before they replace anything, and secret files are excluded.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.3",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.3",
      },
    ],
  },
  {
    version: "v0.2.2 — Settings Resilience & Webhook Retries",
    tag: "Release",
    date: "2026-12-15",
    highlights: [
      "Guarded incomplete backend payloads across Connections, Webhooks, Analytics, and Docker Sandbox settings pages so opening Settings stays responsive.",
      "Added local error and suspense boundaries around Settings and individual sections with one-click Retry and Back to General recovery.",
      "Retried failed outgoing webhook deliveries up to three times before reporting an error.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.2",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.2",
      },
    ],
  },
  {
    version: "v0.2.1 — Worktree Races, Inline AI Editing, Diagnostics, Rules & Docker Sandbox",
    tag: "Release",
    date: "2026-12-15",
    highlights: [
      "Run two agent approaches side by side in isolated worktrees, inspect comparative diffs, and merge the winning branch.",
      "Edit code inline with Ctrl+K, accept Tab ghost-text completions, search the local semantic codebase index, and trigger LSP diagnostic auto-fixes.",
      "Capture live browser runtime and network errors in the preview pane and run an automated QA loop, alongside mobile diff hunk triage, push alerts, and voice dictation.",
      "Manage shared project rules, persistent project memory, token spend analytics, and isolated Docker container sandboxing for agent CLI turns.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.1",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.1",
      },
    ],
  },
  {
    version: "v0.2.0 — Pulse Agents, Automatic Migration & Per-CLI Permissions",
    tag: "Release",
    date: "2026-12-15",
    highlights: [
      "Agent sessions and chats are Pulse agents. Existing tabs, transcripts, and agent files migrate automatically, with a backup written before the update.",
      "Access modes now follow each CLI: Full access, Auto-accept edits, and Supervised behave consistently, and Auto appears only where the CLI has a native reviewer.",
      "Editing the last message works with OMP, and Devin's Full access no longer falls back to its default permission mode.",
      "If the desktop window freezes, a local diagnostic report is written so the hang can be inspected without sending data anywhere.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.2.0",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.2.0",
      },
    ],
  },
  {
    version: "v0.1.9 — Installed Web Companion, Desktop Audit Pass & Tokenized Releases",
    tag: "Release",
    date: "2026-12-13",
    highlights: [
      "The installed Web Companion keeps its asset folders, so the bundled companion opens instead of a blank screen.",
      "Desktop audit pass: clearer update-dialog states, a menu that dismisses on Escape and outside click, toasts below the Windows controls, and Windows CLI detection.",
      "Release delivery and the updater feed work through a server-side GitHub token, ready for a private repository.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.1.9",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.1.9",
      },
    ],
  },
  {
    version: "v0.1.8 — Phone Approvals, In-App Android Updates & Launch Film",
    tag: "Release",
    date: "2026-12-13",
    highlights: [
      "Answer a desktop tool prompt from the companion with Allow or Deny; the desktop accepts only the session and request still waiting.",
      "Android updates check the release feed, download the APK in place with progress, and hand it to the system installer, including the permission step.",
      "A new update feed powers in-app Android updates, and the website now leads with the self-hosted encrypted relay story.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.1.8",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.1.8",
      },
    ],
  },
  {
    version: "v0.1.7 — Remote Connectivity, Agent Reliability & Brand Polish",
    tag: "Release",
    date: "2026-12-12",
    highlights: [
      "Hardened SSH remote stability, encrypted companion relay reliability, and mobile workspace synchronization.",
      "Strengthened ACP transport handling, provider discovery, worktree hook execution, and voice dictation responsiveness.",
      "Polished the desktop, companion mobile, installer, notification, and release surfaces.",
    ],
    links: [
      {
        label: "Windows Installer",
        href: "/api/download?platform=windows&version=0.1.7",
      },
      {
        label: "Android Companion",
        href: "/api/download?platform=android&version=0.1.7",
      },
    ],
  },
  {
    version: "v0.1.6 — Android Polish, What's New Redesign & Portal Polish",
    tag: "Release",
    date: "2026-12-12",
    highlights: [
      "Refreshed Android launcher icons and added the PulseCode icon badge and wordmark across Android Home, Drawer, Sidebar, Connect, and Settings screens.",
      "Upgraded the in-app What's New dialog with crisp dark-mode contrast, cleaner version-comparison cards, and clearer, more readable release notes.",
      "Unified desktop QR/APK downloads, Help links, and app update redirects seamlessly through https://pulsecode-one.vercel.app.",
    ],
  },
  {
    version: "v0.1.5 — 26+ Agent CLIs, ACP Support & Release Hardening",
    tag: "Release",
    date: "2026-12-12",
    highlights: [
      "Expanded Agent CLI & ACP harness coverage across 26+ coding agents including Gemini CLI, GitHub Copilot, Aider, Goose, Qwen Code, Amp, Cline, Kiro, Roo Code, Crush, Mistral Vibe, Kimi, Junie, Auggie, Qoder, Hermes Agent, and Devin.",
      "Unified downloads via pulsecode-one.vercel.app, refreshed PulseCode Android companion branding, and added signed release verification.",
    ],
  },
  {
    version: "v0.1.4 — Silent Auto-Updater, Android APK QR & Post-Update Version Comparison",
    tag: "Release",
    date: "2026-12-11",
    highlights: [
      "Added silent background auto-checking and downloading for signed Windows desktop updates with one-click Restart to update actions and a dedicated Update Dialog.",
      "Added Android companion release resolution and scannable QR code modals inside Mobile Settings and the Update Dialog.",
      "Added automatic post-update What's New comparison dialog showing Major and Minor changes between your previous version and current version (0.1.1+).",
    ],
  },
  {
    version: "v0.1.3 — Pulse Orchestration v2, Embedded Preview Picker & Android Companion",
    tag: "Release",
    date: "2026-12-11",
    highlights: [
      "Added Pulse orchestration controls synchronized across the desktop app and background daemon.",
      "Added Embedded App Preview pane with Design Mode element inspection and structured visual composer attachments.",
      "Added Android companion build alongside zero-knowledge end-to-end encrypted web relay and mobile pairing.",
    ],
  },
  {
    version: "v0.1.2 — Voice Whisper Fallback, Quick Composer & Signed Auto-Updater",
    tag: "Release",
    date: "2026-12-10",
    highlights: [
      "Added a voice dictation engine selector (Auto vs Whisper), a speech language selector (English US, English India, Hindi/Hinglish, System default), and Whisper transcription fallback in Settings.",
      "Added live voice dictation and the animated effort selector (Faster -> Smarter) inside Quick Composer.",
      "Fixed signed Windows installer packaging and updater feed generation for reliable automatic updates.",
      "Resolved provider discovery edge cases, sidebar rail labels, and remaining user-facing string inconsistencies.",
    ],
  },
  {
    version: "v0.1.1 — Pulse Agents, Starburst Identity & Provider Discovery",
    tag: "Release",
    date: "2026-12-09",
    highlights: [
      "Introduced Pulse agents with custom Living Core Starburst iconography.",
      "Improved global Windows binary and model discovery for Pi, omp, and Antigravity.",
      "Added expandable dynamic reasoning steps, live desktop voice dictation, and effort controls.",
    ],
  },
  {
    version: "v0.1.0 — Initial PulseCode Release",
    tag: "Archive",
    date: "2026-12-08",
    highlights: [
      "Unified high-speed local database storage with automatic backup migration from earlier builds.",
      "Native background daemon bridge for persistent sessions across restarts.",
      "Verified lifecycle hooks with trust checks across turns and isolated worktrees.",
      "Background sub-agent orchestration with configurable turn, time, and token budgets.",
      "Zero-knowledge E2EE relay using ephemeral session keys and hardware-accelerated Web Crypto.",
      "Browser companion client and experimental SSH remote host mode for offloading sessions to remote workstations.",
      "Dual-mode background daemon launcher supporting both GUI-attached and always-on service operation.",
    ],
  },
  {
    version: "v0.16.0 — Legacy Foundation (iPhone Beta & Sidebar)",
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
      "React/Tauri remains the production app. The native preview uses the unified workspace database and stores its own preferences separately.",
      "Core providers have discovery, model selection, and native transports in source; live coverage varies by provider and platform during experimental preview.",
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
                  {release.links.map((link) => {
                    // Internal downloads stay in the same tab; only external
                    // destinations open a new window.
                    const external = !link.href.startsWith("/");
                    return (
                      <li key={link.href}>
                        <a
                          href={link.href}
                          {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
                          className="inline-block rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-1.5 font-mono text-xs text-[var(--color-subtle-foreground)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-foreground)]"
                        >
                          {link.label}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
