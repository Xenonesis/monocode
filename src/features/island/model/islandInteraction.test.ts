import { describe, expect, it } from "vitest";
import { deriveIslandInteraction } from "./islandInteraction";
import type { IslandAttentionItem, IslandSessionItem } from "./types";

function makeSession(
  overrides: Partial<IslandSessionItem> = {},
): IslandSessionItem {
  return {
    id: "s1",
    source: "pulsecode",
    projectName: "PulseCode",
    cwd: "/repo",
    title: "Main task",
    harness: "claude",
    phase: "idle",
    subagentCount: 0,
    updatedAt: 100,
    isFocusedInWorkspace: false,
    ...overrides,
  };
}

function makeAttention(
  overrides: Partial<IslandAttentionItem> = {},
): IslandAttentionItem {
  return {
    id: "a1",
    priority: "awaiting_approval",
    title: "Main task",
    subtitle: "Approve: bash",
    projectLabel: "PulseCode",
    timestamp: 100,
    sessionId: "s1",
    cwd: "/repo",
    requestId: 7,
    isFocusedInWorkspace: false,
    ...overrides,
  };
}

describe("deriveIslandInteraction", () => {
  it("shows micro pill in persistent idle mode and hidden in quiet idle mode", () => {
    const persistent = deriveIslandInteraction({
      sessions: [makeSession()],
      attentionQueue: [],
      panelMode: "collapsed",
      mode: "persistent",
      silenced: false,
      wakeSilenced: false,
      smartSuppress: true,
    });
    expect(persistent.outerState).toBe("micro");

    const quiet = deriveIslandInteraction({
      sessions: [makeSession()],
      attentionQueue: [],
      panelMode: "collapsed",
      mode: "quiet",
      silenced: false,
      wakeSilenced: false,
      smartSuppress: true,
    });
    expect(quiet.outerState).toBe("hidden");
  });

  it("shows compact pill when a session is running in persistent mode", () => {
    const state = deriveIslandInteraction({
      sessions: [makeSession({ phase: "running" })],
      attentionQueue: [],
      panelMode: "collapsed",
      mode: "persistent",
      silenced: false,
      wakeSilenced: false,
      smartSuppress: true,
    });
    expect(state.outerState).toBe("compact");
    expect(state.hasRunning).toBe(true);
  });

  it("auto-expands on unfocused blocking alerts even when silenced", () => {
    const state = deriveIslandInteraction({
      sessions: [makeSession({ phase: "waiting_approval" })],
      attentionQueue: [makeAttention({ isFocusedInWorkspace: false })],
      panelMode: "collapsed",
      mode: "quiet",
      silenced: true,
      wakeSilenced: true,
      smartSuppress: true,
    });
    expect(state.outerState).toBe("expanded");
    expect(state.hasBlockingAlert).toBe(true);
  });

  it("smart-suppresses blocking auto-expand for focused workspace session", () => {
    const state = deriveIslandInteraction({
      sessions: [
        makeSession({
          phase: "waiting_approval",
          isFocusedInWorkspace: true,
        }),
      ],
      attentionQueue: [makeAttention({ isFocusedInWorkspace: true })],
      panelMode: "collapsed",
      mode: "quiet",
      silenced: false,
      wakeSilenced: false,
      smartSuppress: true,
    });
    expect(state.outerState).toBe("hidden");
    expect(state.hasBlockingAlert).toBe(false);
    expect(state.visibleAttention).toHaveLength(0);
  });

  it("suppresses non-blocking peeks during wake silence", () => {
    const state = deriveIslandInteraction({
      sessions: [makeSession({ phase: "completed" })],
      attentionQueue: [makeAttention({ priority: "completed_unread" })],
      panelMode: "collapsed",
      mode: "quiet",
      silenced: false,
      wakeSilenced: true,
      smartSuppress: true,
    });
    expect(state.outerState).toBe("hidden");
  });

  it("stays expanded when user explicitly opened the session list", () => {
    const state = deriveIslandInteraction({
      sessions: [makeSession()],
      attentionQueue: [],
      panelMode: "sessions",
      mode: "persistent",
      silenced: true,
      wakeSilenced: true,
      smartSuppress: true,
    });
    expect(state.outerState).toBe("expanded");
  });

  it("shows compact pill while running in quiet mode", () => {
    const state = deriveIslandInteraction({
      sessions: [makeSession({ phase: "running" })],
      attentionQueue: [],
      panelMode: "collapsed",
      mode: "quiet",
      silenced: false,
      wakeSilenced: false,
      smartSuppress: true,
      recentlyActive: false,
    });
    expect(state.outerState).toBe("compact");
    expect(state.hasRunning).toBe(true);
  });

  it("stays visible during quiet idle grace then auto-hides even with stale alerts", () => {
    const grace = deriveIslandInteraction({
      sessions: [makeSession({ phase: "completed" })],
      attentionQueue: [makeAttention({ priority: "completed_unread" })],
      panelMode: "collapsed",
      mode: "quiet",
      silenced: false,
      wakeSilenced: false,
      smartSuppress: true,
      recentlyActive: true,
    });
    expect(grace.outerState).toBe("compact");

    const hidden = deriveIslandInteraction({
      sessions: [makeSession({ phase: "completed" })],
      attentionQueue: [makeAttention({ priority: "completed_unread" })],
      panelMode: "collapsed",
      mode: "quiet",
      silenced: false,
      wakeSilenced: false,
      smartSuppress: true,
      recentlyActive: false,
    });
    expect(hidden.outerState).toBe("hidden");
  });

  it("auto-expands on blocking attention even after quiet idle hide", () => {
    const state = deriveIslandInteraction({
      sessions: [makeSession({ phase: "waiting_question" })],
      attentionQueue: [
        makeAttention({
          priority: "awaiting_question",
          isFocusedInWorkspace: false,
        }),
      ],
      panelMode: "collapsed",
      mode: "quiet",
      silenced: true,
      wakeSilenced: true,
      smartSuppress: true,
      recentlyActive: false,
    });
    expect(state.outerState).toBe("expanded");
    expect(state.hasBlockingAlert).toBe(true);
  });
});
