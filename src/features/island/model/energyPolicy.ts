import type { IslandOuterState, IslandSessionItem } from "./types";

export type IslandEnergyMode = "active" | "idle-visible" | "quiet-background";

export function getIslandEnergyMode(
  sessions: readonly Pick<IslandSessionItem, "phase">[],
  outerState: IslandOuterState,
): IslandEnergyMode {
  if (
    sessions.some(
      (s) =>
        s.phase === "running" ||
        s.phase === "waiting_approval" ||
        s.phase === "waiting_question" ||
        s.phase === "error",
    )
  ) {
    return "active";
  }
  if (outerState !== "hidden") {
    return "idle-visible";
  }
  return "quiet-background";
}

export function islandHoverPollMs(mode: IslandEnergyMode): number {
  switch (mode) {
    case "active":
      return 120;
    case "idle-visible":
      return 250;
    case "quiet-background":
      return 500;
  }
}

export function islandAnimationFpsScale(mode: IslandEnergyMode): number {
  switch (mode) {
    case "active":
      return 1;
    case "idle-visible":
      return 0.75;
    case "quiet-background":
      return 0;
  }
}

export function shouldSilenceAfterWake(
  previousTimestampMs: number,
  currentTimestampMs: number,
  thresholdMs = 45_000,
): boolean {
  return currentTimestampMs - previousTimestampMs > thresholdMs;
}
