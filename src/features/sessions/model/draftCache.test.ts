import { describe, expect, it, vi } from "vitest";
import {
  clearComposerDraft,
  getComposerAttachments,
  getComposerDraft,
  getComposerMcpTags,
  setComposerAttachments,
  setComposerDraft,
  setComposerMcpTags,
  subscribeComposerAttachments,
} from "./draftCache";
import { newMcpTag } from "./mcpPicker";
import type { Attachment } from "./session";

describe("draftCache", () => {
  it("returns undefined for a session that never had a draft", () => {
    expect(getComposerDraft("never-seen")).toBeUndefined();
  });

  it("gives back the last text set for a session, across separate reads", () => {
    // This is the actual bug: SessionPane used to keep the composer's text
    // in a component-local ref, so closing a session's pane (unmounting
    // SessionPane) and reopening it - a fresh component instance calling
    // getComposerDraft again - lost whatever was typed. A module-level
    // cache has to answer the same text back on a later, independent read.
    setComposerDraft("s1", "half-typed message");

    expect(getComposerDraft("s1")).toBe("half-typed message");
  });

  it("keeps drafts for different sessions apart", () => {
    setComposerDraft("s2", "draft for session two");
    setComposerDraft("s3", "draft for session three");

    expect(getComposerDraft("s2")).toBe("draft for session two");
    expect(getComposerDraft("s3")).toBe("draft for session three");
  });

  it("treats setting an empty string as clearing the draft", () => {
    setComposerDraft("s4", "something");
    setComposerDraft("s4", "");

    expect(getComposerDraft("s4")).toBeUndefined();
  });

  it("clearComposerDraft removes a stored draft", () => {
    setComposerDraft("s5", "will be cleared");
    clearComposerDraft("s5");

    expect(getComposerDraft("s5")).toBeUndefined();
  });

  it("keeps MCP tag metadata with its session draft", () => {
    const tag = newMcpTag(
      {
        provider: "codex",
        name: "docs",
        scope: "user",
        configPath: "/config.toml",
        transport: "stdio",
      },
      [],
    );
    setComposerDraft("mcp-one", `Ask ${tag.token}`);
    setComposerMcpTags("mcp-one", [tag]);
    setComposerDraft("mcp-two", "Another draft");
    expect(getComposerMcpTags("mcp-one")).toEqual([tag]);
    expect(getComposerMcpTags("mcp-two")).toEqual([]);
    setComposerDraft("mcp-one", "");
    expect(getComposerMcpTags("mcp-one")).toEqual([]);
  });

  it("persists composer attachments across unmount and notifies subscribers", () => {
    const file: Attachment = {
      id: "att-1",
      name: "shot.png",
      mimeType: "image/png",
      kind: "image",
      size: 128,
      path: "/tmp/shot.png",
    };
    const listener = vi.fn();
    const unsubscribe = subscribeComposerAttachments("att-session", listener);

    setComposerAttachments("att-session", [file]);
    expect(getComposerAttachments("att-session")).toEqual([file]);
    expect(listener).not.toHaveBeenCalled();

    setComposerAttachments("att-session", [file], { notify: true });
    expect(listener).toHaveBeenCalledWith([file]);

    // Clearing draft text alone must not wipe staged attachments.
    setComposerDraft("att-session", "hello");
    setComposerDraft("att-session", "");
    expect(getComposerAttachments("att-session")).toEqual([file]);

    clearComposerDraft("att-session");
    expect(getComposerAttachments("att-session")).toEqual([]);
    expect(listener).toHaveBeenLastCalledWith([]);
    unsubscribe();
  });
});
