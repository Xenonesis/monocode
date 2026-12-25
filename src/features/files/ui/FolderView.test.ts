// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FsEntry } from "../../../platform/tauri/fs";

const listDirMock = vi.fn<(path: string) => Promise<FsEntry[]>>();
const revealPathMock = vi.fn<(path: string) => Promise<void>>();

vi.mock("../../../platform/tauri/fs", async () => {
  const actual = await vi.importActual<
    typeof import("../../../platform/tauri/fs")
  >("../../../platform/tauri/fs");
  return {
    ...actual,
    listDir: (path: string) => listDirMock(path),
    revealPath: (path: string) => revealPathMock(path),
  };
});

import { FolderView } from "./FolderView";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  listDirMock.mockReset();
  revealPathMock.mockReset();
  revealPathMock.mockResolvedValue(undefined);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

describe("FolderView", () => {
  it("lists directories before files, navigates into subfolders, and opens files", async () => {
    listDirMock.mockImplementation(async (dir) => {
      if (dir === "/repo/.venv") {
        return [
          {
            name: "pyvenv.cfg",
            path: "/repo/.venv/pyvenv.cfg",
            isDir: false,
            isHidden: false,
          },
          {
            name: "Scripts",
            path: "/repo/.venv/Scripts",
            isDir: true,
            isHidden: false,
          },
        ];
      }
      if (dir === "/repo/.venv/Scripts") {
        return [
          {
            name: "python.exe",
            path: "/repo/.venv/Scripts/python.exe",
            isDir: false,
            isHidden: false,
          },
        ];
      }
      return [];
    });

    const onOpenFile = vi.fn();

    await act(async () => {
      root.render(
        createElement(FolderView, {
          path: "/repo/.venv",
          cwd: "/repo",
          onOpenFile,
        }),
      );
      await Promise.resolve();
    });

    const buttons = Array.from(container.querySelectorAll("button")).map((b) =>
      b.textContent?.trim(),
    );
    expect(buttons).toContain("Scripts");
    expect(buttons).toContain("pyvenv.cfg");
    expect(buttons.indexOf("Scripts")).toBeLessThan(
      buttons.indexOf("pyvenv.cfg"),
    );

    const scriptsBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Scripts",
    );
    await act(async () => {
      scriptsBtn?.click();
      await Promise.resolve();
    });

    expect(container.textContent).toContain("python.exe");

    const fileBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "python.exe",
    );
    act(() => {
      fileBtn?.click();
    });
    expect(onOpenFile).toHaveBeenCalledWith("/repo/.venv/Scripts/python.exe");
  });
});
