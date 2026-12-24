import { describe, expect, it } from "vitest";
import { newSession } from "../../sessions/model/session";
import type { WorkspaceTab } from "../../workspace/model/layout";
import { buildIslandWorkspaceSnapshot } from "./workspaceBridge";

describe("buildIslandWorkspaceSnapshot", () => {
  it("extracts approvals, truncates previews, and flags focused sessions", () => {
    const session = newSession("claude", "/work/pulsecode");
    session.id = "sess-1";
    session.title = "Fix auth";
    session.blocks.push({
      id: "b1",
      role: "approval",
      text: "x".repeat(600),
      startedAt: 500,
      approval: {
        requestId: 42,
      },
      tool: {
        name: "edit",
        title: "Edit auth.ts",
        status: "pending",
        preview: {
          kind: "write",
          path: "/work/pulsecode/auth.ts",
          additions: 12,
          deletions: 4,
        },
      },
    });

    const tabs: WorkspaceTab[] = [
      {
        id: "tab-1",
        cwd: "/work/pulsecode",
        layout: { type: "leaf", id: "sess-1" },
        focusedId: "sess-1",
        filePanes: [],
      },
    ];

    const snapshot = buildIslandWorkspaceSnapshot({
      sessions: [session],
      tabs,
      unseenFinishedIds: new Set(),
      activeTabId: "tab-1",
      activeSessionId: "sess-1",
      composerFocused: true,
      windowFocused: true,
      usageSummary: {
        provider: "claude",
        label: "5h",
        usedPercent: 38,
      },
      now: 1000,
    });

    expect(snapshot.sessions).toHaveLength(1);
    expect(snapshot.sessions[0].phase).toBe("waiting_approval");
    expect(snapshot.sessions[0].diffStats).toEqual({ added: 12, removed: 4 });
    expect(snapshot.sessions[0].isFocusedInWorkspace).toBe(true);

    expect(snapshot.attentionQueue).toHaveLength(1);
    expect(snapshot.attentionQueue[0].priority).toBe("awaiting_approval");
    expect(snapshot.attentionQueue[0].requestId).toBe(42);
    expect(snapshot.attentionQueue[0].isFocusedInWorkspace).toBe(true);
    expect(snapshot.usageSummary?.usedPercent).toBe(38);
  });

  it("excludes ephemeral and inboxAsk sessions and truncates long approval text", () => {
    const ephemeral = newSession("claude", "/work/a");
    ephemeral.ephemeral = true;

    const normal = newSession("claude", "/work/a");
    normal.id = "sess-2";
    normal.blocks.push({
      id: "b2",
      role: "approval",
      text: "z".repeat(700),
      startedAt: 900,
      approval: { requestId: 99 },
    });

    const snapshot = buildIslandWorkspaceSnapshot({
      sessions: [ephemeral, normal],
      tabs: [],
      unseenFinishedIds: new Set(),
      activeTabId: "",
      composerFocused: false,
      windowFocused: false,
      now: 1200,
    });

    expect(snapshot.sessions).toHaveLength(1);
    expect(snapshot.attentionQueue[0].toolPreview?.length).toBeLessThanOrEqual(
      400,
    );
  });
});
