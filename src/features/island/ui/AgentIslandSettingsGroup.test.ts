// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { AgentIslandSettingsGroup } from "./AgentIslandSettingsGroup";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../../platform/tauri/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../platform/tauri/platform")>()),
  IS_MAC: false,
  IS_WIN: true,
}));

let container: HTMLDivElement;
let root: Root;

async function flush() {
  for (let tick = 0; tick < 4; tick += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function keyDown(init: KeyboardEventInit) {
  window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
}

function keyUp(init: KeyboardEventInit) {
  window.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, ...init }));
}

function findButton(text: string): HTMLButtonElement {
  const match = Array.from(container.querySelectorAll("button")).find((btn) =>
    btn.textContent?.includes(text),
  );
  if (!match) {
    throw new Error(`Button containing "${text}" not found`);
  }
  return match;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.mocked(invoke).mockReset();
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "agent_island_list_displays") return [];
    if (command === "agent_island_get_delivery_state") return { isWayland: false };
    if (command === "agent_island_hook_doctor") {
      return {
        bridgeExecutable: "PulseCode.exe",
        bridgeAvailable: true,
        server: {
          running: true,
          transport: "tcp",
          endpoint: "127.0.0.1:12345",
          port: 12345,
          stateFile: "~/.pulsecode/island-hook.json",
          activeExternalSessions: 0,
          pendingRequests: 0,
        },
        clis: [],
      };
    }
    return undefined;
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllGlobals();
});

describe("AgentIslandSettingsGroup shortcut recorder", () => {
  it("previews modifier keys without flashing an error, then binds Ctrl+Alt+K and resets", async () => {
    await act(async () => {
      root.render(createElement(AgentIslandSettingsGroup));
    });
    await flush();

    await act(async () => {
      findButton("Ctrl+Shift+Space").click();
    });
    expect(container.textContent).toContain("Press shortcut…");

    await act(async () => {
      keyDown({ key: "Control", code: "ControlLeft", ctrlKey: true });
    });
    expect(container.textContent).toContain("Ctrl+");
    expect(container.textContent).not.toContain(
      "Use Command or Control with another key.",
    );

    await act(async () => {
      keyDown({ key: "Alt", code: "AltLeft", ctrlKey: true, altKey: true });
    });
    expect(container.textContent).toContain("Ctrl+Alt+");
    expect(container.textContent).not.toContain(
      "Use Command or Control with another key.",
    );

    await act(async () => {
      keyDown({ key: "k", code: "KeyK", ctrlKey: true, altKey: true });
    });
    await flush();

    expect(invoke).toHaveBeenCalledWith(
      "agent_island_set_quick_prompt_shortcut",
      { enabled: true, shortcut: "Control+Option+KeyK" },
    );
    expect(container.textContent).toContain("Ctrl+Alt+K");

    await act(async () => {
      findButton("Reset").click();
    });
    await flush();

    expect(invoke).toHaveBeenCalledWith(
      "agent_island_set_quick_prompt_shortcut",
      { enabled: true, shortcut: "Control+Shift+Space" },
    );
    expect(container.textContent).toContain("Ctrl+Shift+Space");
  });

  it("rejects non-global chords without Command/Control and clears on Escape", async () => {
    await act(async () => {
      root.render(createElement(AgentIslandSettingsGroup));
    });
    await flush();

    await act(async () => {
      findButton("Ctrl+Shift+Space").click();
    });
    await act(async () => {
      keyDown({ key: "Alt", code: "AltLeft", altKey: true });
    });
    expect(container.textContent).not.toContain(
      "Use Command or Control with another key.",
    );

    await act(async () => {
      keyDown({ key: "k", code: "KeyK", altKey: true });
    });
    expect(container.textContent).toContain(
      "Use Command or Control with another key.",
    );

    await act(async () => {
      keyUp({ key: "Alt", code: "AltLeft", altKey: false });
      keyDown({ key: "Escape", code: "Escape" });
    });
    expect(container.textContent).not.toContain(
      "Use Command or Control with another key.",
    );
    expect(container.textContent).toContain("Ctrl+Shift+Space");
  });
});
