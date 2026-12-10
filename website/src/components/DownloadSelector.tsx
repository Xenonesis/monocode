"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, Laptop, Monitor, Terminal } from "lucide-react";
import {
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
  LATEST_RELEASE_API_URL,
  SITE_VERSION,
} from "@/lib/site";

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

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
}

interface GitHubLatestRelease {
  tag_name?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

const GITHUB_RELEASES_LATEST_URL = `${GITHUB_RELEASES_URL}/latest`;

const DEFAULT_RELEASES: Record<PlatformKey, PlatformRelease> = {
  windows: {
    label: "Windows (x64)",
    subtitle: "NSIS Installer + Auto-Updater",
    primaryLabel: `Download PulseCode_${SITE_VERSION}_x64-setup.exe`,
    primaryUrl: `${GITHUB_RELEASES_LATEST_URL}/download/PulseCode_${SITE_VERSION}_x64-setup.exe`,
    secondaryLabel: `Release Notes (v${SITE_VERSION})`,
    secondaryUrl: GITHUB_RELEASES_LATEST_URL,
    command: "monocode-daemon.exe --service --port 8787",
    notes: "Windows 10 / 11 x86_64 · Signed NSIS installer with in-app auto-updater",
  },
  macos: {
    label: "macOS",
    subtitle: "Apple Silicon & Intel (Build from Source)",
    primaryLabel: "macOS Build Guide",
    primaryUrl: `${GITHUB_REPO_URL}/blob/main/docs/building.md`,
    secondaryLabel: "Release Roadmap",
    secondaryUrl: "/changelog",
    command: "monocode-daemon relay --bind 127.0.0.1:8787",
    notes:
      "macOS 13+ · No prebuilt .dmg in the latest PulseCode release; build locally via the build guide",
  },
  linux: {
    label: "Linux (x86_64)",
    subtitle: ".deb, .rpm, and AppImage (Upstream Releases)",
    primaryLabel: "Linux Install Guide",
    primaryUrl: `${GITHUB_REPO_URL}/blob/main/docs/install.md`,
    secondaryLabel: "Release Roadmap",
    secondaryUrl: "/changelog",
    command: "monocode-daemon --service --bind 127.0.0.1:8787",
    notes:
      "Ubuntu / Debian / Fedora · .deb, .rpm, and AppImage packages are published with upstream releases (see install guide); Wayland & X11 supported",
  },
};

export function DownloadSelector() {
  const [platform, setPlatform] = useState<PlatformKey>("windows");
  const [copied, setCopied] = useState(false);
  const [releases, setReleases] = useState<Record<PlatformKey, PlatformRelease>>(DEFAULT_RELEASES);

  useEffect(() => {
    const controller = new AbortController();

    async function loadLatestRelease() {
      try {
        const response = await fetch(LATEST_RELEASE_API_URL, {
          headers: { Accept: "application/vnd.github+json" },
          signal: controller.signal,
        });
        if (!response.ok) return;

        const data = (await response.json()) as GitHubLatestRelease;
        const assets = data.assets ?? [];
        const tag = data.tag_name?.trim() || "latest";
        const releaseUrl = data.html_url || GITHUB_RELEASES_LATEST_URL;

        const winExe = assets.find(
          (asset) => asset.name.endsWith(".exe") && !asset.name.endsWith(".sig"),
        );
        const macDmg = assets.find(
          (asset) => asset.name.endsWith(".dmg") && !asset.name.endsWith(".sig"),
        );
        const linuxPkg = assets.find(
          (asset) =>
            (asset.name.endsWith(".AppImage") || asset.name.endsWith(".deb")) &&
            !asset.name.endsWith(".sig"),
        );

        setReleases((prev) => ({
          windows: winExe
            ? {
                ...prev.windows,
                primaryLabel: `Download ${winExe.name}`,
                primaryUrl: winExe.browser_download_url,
                secondaryLabel: `Release Notes (${tag})`,
                secondaryUrl: releaseUrl,
              }
            : {
                ...prev.windows,
                secondaryLabel: `Release Notes (${tag})`,
                secondaryUrl: releaseUrl,
              },
          macos: macDmg
            ? {
                ...prev.macos,
                subtitle: "Apple Silicon & Intel (.dmg)",
                primaryLabel: `Download ${macDmg.name}`,
                primaryUrl: macDmg.browser_download_url,
                secondaryLabel: `Release Notes (${tag})`,
                secondaryUrl: releaseUrl,
                notes: "macOS 13+ · Prebuilt .dmg package",
              }
            : prev.macos,
          linux: linuxPkg
            ? {
                ...prev.linux,
                subtitle: ".deb, .rpm, and AppImage",
                primaryLabel: `Download ${linuxPkg.name}`,
                primaryUrl: linuxPkg.browser_download_url,
                secondaryLabel: `Release Notes (${tag})`,
                secondaryUrl: releaseUrl,
                notes: "Ubuntu / Debian / Fedora · Wayland & X11 supported",
              }
            : prev.linux,
        }));
      } catch {
        // Keep default fallback URLs if GitHub API is unreachable or rate-limited.
      }
    }

    void loadLatestRelease();
    return () => controller.abort();
  }, []);

  const active = releases[platform];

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
        role="group"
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
              aria-pressed={selected}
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
              target="_blank"
              rel="noreferrer"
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
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-md border border-[var(--color-border)] bg-[var(--color-card)] px-2.5 py-1 font-mono text-xs text-[var(--color-foreground)] transition-colors duration-200 hover:border-[var(--color-border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)]"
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
