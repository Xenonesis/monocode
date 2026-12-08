"use client";

import { useState } from "react";
import { Check, Copy, Download, Laptop, Monitor, Terminal } from "lucide-react";

type PlatformKey = "windows" | "macos" | "linux";

interface PlatformRelease {
  label: string;
  subtitle: string;
  primaryLabel: string;
  primaryUrl: string;
  secondaryLabel: string;
  secondaryUrl: string;
  command: string;
  notes: string;
}

const RELEASES: Record<PlatformKey, PlatformRelease> = {
  windows: {
    label: "Windows (x64)",
    subtitle: "NSIS Installer + Portable Daemon",
    primaryLabel: "Download PulseCode_0.1.0_x64-setup.exe",
    primaryUrl: "/downloads/PulseCode_0.1.0_x64-setup.exe",
    secondaryLabel: "Release Notes (v0.1.0)",
    secondaryUrl: "/changelog",
    command: "monocode-daemon.exe --service --port 8787",
    notes: "Windows 10 / 11 x86_64 · WebView2 + bundled monocode-daemon.exe",
  },
  macos: {
    label: "macOS",
    subtitle: "Apple Silicon & Intel (Build from Source)",
    primaryLabel: "macOS Build Guide (Docs)",
    primaryUrl: "/docs",
    secondaryLabel: "Release Roadmap",
    secondaryUrl: "/changelog",
    command: "monocode-daemon relay --bind 127.0.0.1:8787",
    notes: "macOS 13+ · Prebuilt .dmg packages coming soon; build locally via Docs",
  },
  linux: {
    label: "Linux (x86_64)",
    subtitle: ".deb, .rpm, and AppImage (Build from Source)",
    primaryLabel: "Linux Build Guide (Docs)",
    primaryUrl: "/docs",
    secondaryLabel: "Release Roadmap",
    secondaryUrl: "/changelog",
    command: "monocode-daemon --service --bind 127.0.0.1:8787",
    notes: "Ubuntu / Debian / Fedora · Wayland & X11 supported",
  },
};

export function DownloadSelector() {
  const [platform, setPlatform] = useState<PlatformKey>("windows");
  const [copied, setCopied] = useState(false);

  const active = RELEASES[platform];
  const isLocalDownload = active.primaryUrl.startsWith("/downloads/");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(active.command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)]/85 p-6 backdrop-blur-sm sm:p-8">
      <div
        role="tablist"
        aria-label="Select operating system"
        className="mb-6 inline-flex flex-wrap gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-1.5"
      >
        {(
          [
            { key: "windows", label: "Windows", Icon: Monitor },
            { key: "macos", label: "macOS", Icon: Laptop },
            { key: "linux", label: "Linux", Icon: Terminal },
          ] as const
        ).map(({ key, label, Icon }) => {
          const selected = platform === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setPlatform(key)}
              className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)] ${
                selected
                  ? "bg-[var(--color-accent)] text-[var(--color-on-accent)] font-semibold"
                  : "text-[var(--color-muted-foreground)] hover:bg-[var(--color-primary)] hover:text-[var(--color-foreground)]"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-center">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--color-accent)]">
            {active.label}
          </p>
          <h3 className="mt-1 font-[family-name:var(--font-space-grotesk)] text-2xl font-bold text-[var(--color-foreground)]">
            {active.subtitle}
          </h3>
          <p className="mt-2 text-sm text-[var(--color-muted-foreground)]">{active.notes}</p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href={active.primaryUrl}
              download={isLocalDownload ? "PulseCode_0.1.0_x64-setup.exe" : undefined}
              target={isLocalDownload ? undefined : "_blank"}
              rel={isLocalDownload ? undefined : "noreferrer"}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-on-accent)] transition-colors duration-200 hover:bg-[var(--color-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{active.primaryLabel}</span>
            </a>

            <a
              href={active.secondaryUrl}
              target={active.secondaryUrl.startsWith("/") ? undefined : "_blank"}
              rel={active.secondaryUrl.startsWith("/") ? undefined : "noreferrer"}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-foreground)] transition-colors duration-200 hover:border-[var(--color-muted-foreground)] hover:bg-[var(--color-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)]"
            >
              <span>{active.secondaryLabel}</span>
            </a>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-code-bg)] p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-xs text-[var(--color-muted-foreground)]">
              Always-On Daemon Mode
            </span>
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy daemon command"
              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-md border border-[var(--color-border)] bg-[var(--color-card)] px-2.5 py-1 font-mono text-xs text-[var(--color-foreground)] transition-colors duration-200 hover:border-[var(--color-border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--color-accent)]" aria-hidden="true" />
                  <span className="text-[var(--color-accent)]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
          <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-[var(--color-code-fg)]">
            <code>{active.command}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
