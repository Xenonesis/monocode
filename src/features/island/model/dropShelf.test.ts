import { describe, expect, it } from "vitest";
import {
  checkAttachmentBytesLimit,
  formatByteSize,
  ISLAND_MAX_SHELF_BYTES,
  ISLAND_MAX_SHELF_FILES,
  stageShelfFiles,
} from "./dropShelf";
import {
  defaultIslandQuickPromptShortcut,
  detectQuickPromptShortcutConflict,
} from "./preferences";

describe("dropShelf", () => {
  it("formats byte sizes cleanly", () => {
    expect(formatByteSize(0)).toBe("0 B");
    expect(formatByteSize(512)).toBe("512 B");
    expect(formatByteSize(2048)).toBe("2.0 KB");
    expect(formatByteSize(12 * 1024)).toBe("12 KB");
    expect(formatByteSize(2.5 * 1024 * 1024)).toBe("2.5 MB");
    expect(formatByteSize(20 * 1024 * 1024)).toBe("20 MB");
  });

  it("deduplicates paths and skips OS junk files", () => {
    const result = stageShelfFiles(
      [{ path: "/tmp/a.png", name: "a.png", size: 100, isDir: false }],
      [
        { path: "/tmp/a.png", name: "a.png", size: 100, isDir: false },
        { path: "/tmp/.DS_Store", name: ".DS_Store", size: 64, isDir: false },
        { path: "/tmp/Thumbs.db", name: "Thumbs.db", size: 64, isDir: false },
        { path: "/tmp/b.ts", name: "b.ts", size: 250, isDir: false },
      ],
    );
    expect(result.error).toBeNull();
    expect(result.files.map((f) => f.name)).toEqual(["a.png", "b.ts"]);
  });

  it("allows folders without counting toward the byte cap", () => {
    const result = stageShelfFiles([], [
      { path: "/repo/src", name: "src", size: 999_999_999, isDir: true },
    ]);
    expect(result.error).toBeNull();
    expect(result.files).toEqual([
      { path: "/repo/src", name: "src", size: 0, isDir: true },
    ]);
  });

  it("enforces the 20-file staging cap", () => {
    const incoming = Array.from({ length: ISLAND_MAX_SHELF_FILES + 2 }, (_, i) => ({
      path: `/tmp/f${i}.txt`,
      name: `f${i}.txt`,
      size: 10,
      isDir: false,
    }));
    const result = stageShelfFiles([], incoming);
    expect(result.files).toHaveLength(ISLAND_MAX_SHELF_FILES);
    expect(result.error).toContain(`${ISLAND_MAX_SHELF_FILES}`);
  });

  it("enforces the 20 MiB total byte cap", () => {
    const elevenMb = 11 * 1024 * 1024;
    const result = stageShelfFiles(
      [{ path: "/tmp/1.bin", name: "1.bin", size: elevenMb, isDir: false }],
      [{ path: "/tmp/2.bin", name: "2.bin", size: elevenMb, isDir: false }],
    );
    expect(result.files).toHaveLength(1);
    expect(result.error).toContain("20 MB");
    expect(
      checkAttachmentBytesLimit(ISLAND_MAX_SHELF_BYTES, [{ size: 1 }]),
    ).toContain("20 MB");
    expect(
      checkAttachmentBytesLimit(ISLAND_MAX_SHELF_BYTES - 10, [{ size: 10 }]),
    ).toBeNull();
  });
});

describe("quick prompt shortcut defaults & conflict detection", () => {
  it("uses platform-appropriate defaults", () => {
    expect(defaultIslandQuickPromptShortcut(true)).toBe("Command+Shift+Space");
    expect(defaultIslandQuickPromptShortcut(false)).toBe("Control+Shift+Space");
  });

  it("detects canonical conflicts on macOS only when Quick Composer is enabled", () => {
    expect(
      detectQuickPromptShortcutConflict({
        islandShortcut: "Shift+Command+Space",
        quickComposerEnabled: true,
        quickComposerShortcut: "Command+Shift+Space",
        isMac: true,
      }),
    ).toMatch(/Conflicts with Quick Composer/);

    expect(
      detectQuickPromptShortcutConflict({
        islandShortcut: "Command+Shift+Space",
        quickComposerEnabled: false,
        quickComposerShortcut: "Command+Shift+Space",
        isMac: true,
      }),
    ).toBeNull();

    expect(
      detectQuickPromptShortcutConflict({
        islandShortcut: "Control+Shift+Space",
        quickComposerEnabled: true,
        quickComposerShortcut: "Control+Shift+Space",
        isMac: false,
      }),
    ).toBeNull();

    expect(
      detectQuickPromptShortcutConflict({
        islandShortcut: "Command+Option+Space",
        quickComposerEnabled: true,
        quickComposerShortcut: "Command+Shift+Space",
        isMac: true,
      }),
    ).toBeNull();
  });
});
