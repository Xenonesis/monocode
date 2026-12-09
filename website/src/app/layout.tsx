import type { Metadata } from "next";
import { IBM_Plex_Sans, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import { SiteBackground } from "@/components/SiteBackground";
import { SiteLoader } from "@/components/SiteLoader";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PulseCode — A GUI for Your Coding Agents",
  description:
    "Run Claude Code, Codex, Cursor, Antigravity, OpenCode, and Pi side by side, with voice dictation, effort control, and live thinking indicators. Built with a Rust daemon, Git worktree hooks, SSH remote mode, and zero-knowledge E2EE web & mobile pairing.",
  keywords: [
    "PulseCode",
    "coding agent GUI",
    "Claude Code",
    "Codex",
    "Git worktrees",
    "developer workspace",
    "Tauri",
    "GPUI",
  ],
  openGraph: {
    title: "PulseCode — A GUI for Your Coding Agents",
    description:
      "Multi-agent tabs, parallel Git worktrees, headless SSH daemon, and E2EE web companion. Zero token markup.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "PulseCode — A GUI for Your Coding Agents",
    description:
      "Run all your coding agents side by side with parallel Git worktrees, SSH remote mode, and E2EE relay.",
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('pulsecode-theme');var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);document.documentElement.style.colorScheme=d?'dark':'light';}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${ibmPlexSans.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-[var(--color-background)] text-[var(--color-foreground)] selection:bg-[#4da3f5]/30 selection:text-[var(--color-foreground)]">
        <ThemeProvider>
          <SiteLoader />
          <SiteBackground />
          <div className="relative z-10 flex min-h-full flex-col">{children}</div>
        </ThemeProvider>
      </body>
    </html>
  );
}
