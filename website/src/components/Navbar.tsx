import Link from "next/link";
import { ArrowUpRight, Download } from "lucide-react";
import { PulseCodeLogo } from "./PulseCodeLogo";
import { ThemeToggle } from "./ThemeToggle";

export function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--color-border)]/80 bg-[var(--color-background)]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="group flex items-center gap-2.5 rounded-lg py-1 pr-2 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)]"
        >
          <span className="pulsecode-badge flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F172A] ring-1 ring-[var(--color-border)]">
            <PulseCodeLogo variant="mark" className="h-6 w-6 text-[#F8FAFC]" />
          </span>
          <span className="font-[family-name:var(--font-space-grotesk)] text-lg font-semibold tracking-tight text-[var(--color-foreground)]">
            PulseCode
          </span>
          <span className="hidden rounded-full border border-[var(--color-border)] bg-[var(--color-card)] px-2 py-0.5 font-mono text-[11px] text-[var(--color-muted-foreground)] sm:inline-block">
            v0.1.0
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-7 text-sm font-medium text-[var(--color-muted-foreground)] md:flex"
        >
          <Link
            href="/#features"
            className="transition-colors duration-200 hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-ring)]"
          >
            Features
          </Link>
          <Link
            href="/#architecture"
            className="transition-colors duration-200 hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-ring)]"
          >
            Architecture
          </Link>
          <Link
            href="/docs"
            className="transition-colors duration-200 hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-ring)]"
          >
            Docs
          </Link>
          <Link
            href="/changelog"
            className="transition-colors duration-200 hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-ring)]"
          >
            Changelog
          </Link>
          <a
            href="https://github.com/hardbeat920/monocode"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 transition-colors duration-200 hover:text-[var(--color-foreground)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-ring)]"
          >
            GitHub
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <Link
            href="/#download"
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-[var(--color-on-accent)] transition-colors duration-200 hover:bg-[var(--color-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Download</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
