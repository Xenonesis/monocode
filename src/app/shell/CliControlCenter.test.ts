// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockRuntime = vi.hoisted(() => ({
  snapshot: {} as Record<
    string,
    {
      harness: string;
      activeCount: number;
      idleCount: number;
      activeSessionIds: string[];
      idleSessionIds: string[];
      pids: number[];
      earliestStartedAt?: number;
    }
  >,
  stopHarnessSessions: vi.fn(() => Promise.resolve(1)),
  killHarnessSessions: vi.fn(() => Promise.resolve(1)),
  stopAllIdleHarnessSessions: vi.fn(() => Promise.resolve(1)),
}));

vi.mock("../../integrations/harness/core/registry", () => ({
  getHarnessRuntimeSnapshot: () => mockRuntime.snapshot,
  subscribeHarnessRuntime: () => () => undefined,
  stopHarnessSessions: (harness: string) =>
    mockRuntime.stopHarnessSessions(harness),
  killHarnessSessions: (harness: string) =>
    mockRuntime.killHarnessSessions(harness),
  stopAllIdleHarnessSessions: () => mockRuntime.stopAllIdleHarnessSessions(),
}));

vi.mock("../../shared/ui/Popover", () => ({
  Popover: ({
    children,
    role,
    className,
    "aria-label": ariaLabel,
  }: {
    children: ReactNode;
    role?: string;
    className?: string;
    "aria-label"?: string;
  }) =>
    createElement("div", { role, className, "aria-label": ariaLabel }, children),
}));

import { CliControlCenter } from "./CliControlCenter";

describe("CliControlCenter", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    mockRuntime.snapshot = {};
    mockRuntime.stopHarnessSessions.mockClear();
    mockRuntime.killHarnessSessions.mockClear();
    mockRuntime.stopAllIdleHarnessSessions.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("renders nothing when no CLI is running or warm", () => {
    act(() => root.render(createElement(CliControlCenter)));
    expect(container.querySelector("[data-cli-control-trigger]")).toBeNull();
  });

  it("shows live counts, Clean idle, Stop, and Kill actions in the popover", async () => {
    mockRuntime.snapshot = {
      codex: {
        harness: "codex",
        activeCount: 2,
        idleCount: 1,
        activeSessionIds: ["s1", "s2"],
        idleSessionIds: ["s3"],
        pids: [1111, 2222],
        earliestStartedAt: Date.now() - 65_000,
      },
      claude: {
        harness: "claude",
        activeCount: 0,
        idleCount: 1,
        activeSessionIds: [],
        idleSessionIds: ["s4"],
        pids: [3333],
      },
    };

    act(() => root.render(createElement(CliControlCenter)));
    const trigger = container.querySelector<HTMLButtonElement>(
      "[data-cli-control-trigger]",
    )!;
    expect(trigger.textContent).toContain("2 live");

    act(() => trigger.click());
    const dialog = container.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Live CLI Control Center"]',
    )!;
    expect(dialog.textContent).toContain("Codex");
    expect(dialog.textContent).toContain("PID 1111, 2222");
    expect(dialog.textContent).toContain("Claude");

    const cleanBtn = [...dialog.querySelectorAll<HTMLButtonElement>("button")].find(
      (b) => b.textContent === "Clean idle",
    )!;
    await act(async () => {
      cleanBtn.click();
    });
    expect(mockRuntime.stopAllIdleHarnessSessions).toHaveBeenCalledTimes(1);

    const stopCodex = dialog.querySelector<HTMLButtonElement>(
      'button[aria-label="Stop Codex"]',
    )!;
    await act(async () => {
      stopCodex.click();
    });
    expect(mockRuntime.stopHarnessSessions).toHaveBeenCalledWith("codex");

    const killClaude = dialog.querySelector<HTMLButtonElement>(
      'button[aria-label="Kill Claude Code"]',
    )!;
    await act(async () => {
      killClaude.click();
    });
    expect(mockRuntime.killHarnessSessions).toHaveBeenCalledWith("claude");
  });
});
