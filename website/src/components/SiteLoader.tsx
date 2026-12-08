"use client";

import { useEffect, useState } from "react";
import { PulseCodeLogo } from "./PulseCodeLogo";

export function SiteLoader() {
  const [phase, setPhase] = useState<"visible" | "fading" | "done">("visible");

  useEffect(() => {
    let faded = false;
    let fadeTimer = 0;
    let unmountTimer = 0;
    const mountedAt = performance.now();
    const minDurationMs = 1900;

    const startFadeOut = () => {
      if (faded) return;
      faded = true;
      const elapsed = performance.now() - mountedAt;
      const wait = Math.max(0, minDurationMs - elapsed);
      fadeTimer = window.setTimeout(() => {
        setPhase("fading");
        unmountTimer = window.setTimeout(() => {
          setPhase("done");
        }, 480);
      }, wait);
    };

    if (document.readyState === "complete") {
      startFadeOut();
    } else {
      window.addEventListener("load", startFadeOut, { once: true });
    }

    const fallbackTimer = window.setTimeout(startFadeOut, 2500);

    return () => {
      window.removeEventListener("load", startFadeOut);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(unmountTimer);
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  if (phase === "done") return null;

  return (
    <div
      role="status"
      aria-label="Loading PulseCode"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--color-background)] transition-all duration-500 ease-out ${
        phase === "fading"
          ? "pointer-events-none scale-[1.015] opacity-0"
          : "opacity-100"
      }`}
    >
      {/* Subtle ambient backdrop spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(77,163,245,0.10)_0%,rgba(34,197,94,0.06)_42%,transparent_72%)] blur-2xl"
      />

      <div className="pulsecode-loader-card relative flex flex-col items-center gap-5">
        <PulseCodeLogo
          variant="loader"
          className="h-24 w-24 text-[var(--color-foreground)]"
        />

        <div className="flex flex-col items-center gap-2.5">
          <span className="font-[family-name:var(--font-space-grotesk)] text-lg font-semibold tracking-tight text-[var(--color-foreground)]">
            PulseCode
          </span>
          <div className="h-[2px] w-28 overflow-hidden rounded-full bg-[var(--color-border)]/70">
            <div className="pulsecode-hairline h-full w-14 rounded-full bg-gradient-to-r from-[#4DA3F5] via-[#22C55E] to-transparent" />
          </div>
        </div>
      </div>
    </div>
  );
}
