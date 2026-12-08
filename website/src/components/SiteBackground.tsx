"use client";

import { useEffect, useState } from "react";
import ShapeWaves from "./ShapeWaves";
import { useTheme } from "./ThemeProvider";

export function SiteBackground() {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setMounted(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const isDark = resolvedTheme === "dark";

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[var(--color-background)]"
      aria-hidden="true"
    >
      {mounted ? (
        <ShapeWaves
          shapes="mixed"
          cellSize={12}
          dotSize={0.72}
          color={isDark ? "#262b36" : "#d4d4d8"}
          hoverColor={isDark ? "#4da3f5" : "#0866c6"}
          bandColors={
            isDark
              ? ["#24272f", "#1b3352", "#163d34"]
              : ["#e4e4e7", "#dbeafe", "#d1fae5"]
          }
          hoverColors={
            isDark
              ? ["#4da3f5", "#38bdf8", "#10b981"]
              : ["#0866c6", "#0284c7", "#10b981"]
          }
          backgroundColor={isDark ? "#0d0d0d" : "#f7f7f7"}
          speed={0.9}
          scale={1.15}
          contrast={1}
          brightness={0.42}
          flow={0}
          direction={0}
          fade={0.08}
          interactive={true}
          splashRadius={44}
          splashStrength={0.42}
          glow={isDark ? 0.35 : 0}
          intro={true}
          introDuration={1.5}
        />
      ) : null}
    </div>
  );
}
