import { describe, expect, it } from "vitest";
import {
  getIslandEnergyMode,
  islandAnimationFpsScale,
  islandHoverPollMs,
  shouldSilenceAfterWake,
} from "./energyPolicy";

describe("energyPolicy", () => {
  it("classifies active, idle-visible, and quiet-background modes", () => {
    expect(getIslandEnergyMode([{ phase: "running" }], "compact")).toBe(
      "active",
    );
    expect(getIslandEnergyMode([{ phase: "waiting_approval" }], "hidden")).toBe(
      "active",
    );
    expect(getIslandEnergyMode([{ phase: "idle" }], "micro")).toBe(
      "idle-visible",
    );
    expect(getIslandEnergyMode([{ phase: "idle" }], "hidden")).toBe(
      "quiet-background",
    );
  });

  it("scales polling interval and animation fps smoothly", () => {
    expect(islandHoverPollMs("active")).toBe(120);
    expect(islandHoverPollMs("idle-visible")).toBe(250);
    expect(islandHoverPollMs("quiet-background")).toBe(500);

    expect(islandAnimationFpsScale("active")).toBe(1);
    expect(islandAnimationFpsScale("idle-visible")).toBe(0.75);
    expect(islandAnimationFpsScale("quiet-background")).toBe(0);
  });

  it("detects sleep wake gaps over 45 seconds", () => {
    expect(shouldSilenceAfterWake(10_000, 50_000)).toBe(false);
    expect(shouldSilenceAfterWake(10_000, 55_001)).toBe(true);
  });
});
