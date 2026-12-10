import type { Metadata } from "next";
import { IBM_Plex_Sans, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import { SiteBackground } from "@/components/SiteBackground";
import { SiteLoader } from "@/components/SiteLoader";
import { PROVIDER_LABELS } from "@/lib/site";
import "./globals.css";

const providerList = new Intl.ListFormat("en", {
  style: "long",
  type: "conjunction",
});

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
  description: `Run ${providerList.format([...PROVIDER_LABELS])} side by side, with voice dictation, effort control, and live thinking indicators. Built with a Rust daemon, Git worktree hooks, an experimental SSH remote host, E2EE web pairing through a self-hostable relay, and direct QUIC/mTLS phone pairing (invite-only iPhone beta).`,
  keywords: [
    "PulseCode",
    "coding agent GUI",
    ...PROVIDER_LABELS,
    "Git worktrees",
    "developer workspace",
    "Tauri",
    "GPUI",
  ],
  openGraph: {
    title: "PulseCode — A GUI for Your Coding Agents",
    description:
      "Multi-agent tabs, parallel Git worktrees, an experimental SSH remote host, an E2EE web companion, and direct phone pairing over QUIC (invite-only iPhone beta). Zero token markup.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "PulseCode — A GUI for Your Coding Agents",
    description:
      "Run all your coding agents side by side with parallel Git worktrees, an experimental SSH remote mode, an E2EE web relay, and direct QUIC phone pairing (invite-only iPhone beta).",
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
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--color-accent)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--color-on-accent)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--color-ring)]">Skip to content</a>
        <ThemeProvider>
          <SiteLoader />
          <SiteBackground />
          <div className="relative z-10 flex min-h-full flex-col">{children}</div>
        </ThemeProvider>
      </body>
    </html>
  );
}
