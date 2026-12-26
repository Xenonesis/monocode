import type {
  IslandAttentionItem,
  IslandMode,
  IslandOuterState,
  IslandSessionItem,
} from "./types";

export type IslandPanelMode =
  | "collapsed"
  | "blocking"
  | "sessions"
  | "drop"
  | "quickPrompt";

export const IDLE_HIDE_DELAY_MS = 5_000;

export type IslandInteractionInput = {
  sessions: readonly IslandSessionItem[];
  attentionQueue: readonly IslandAttentionItem[];
  panelMode: IslandPanelMode;
  mode: IslandMode;
  silenced: boolean;
  wakeSilenced: boolean;
  smartSuppress: boolean;
  /** Optional idle grace flag managed by the shell for auto-hiding after work ends. */
  recentlyActive?: boolean;
};

export type IslandInteractionState = {
  outerState: IslandOuterState;
  hasRunning: boolean;
  hasError: boolean;
  hasBlockingAlert: boolean;
  hasUnfocusedBlockingAlert: boolean;
  hasNonBlockingAlert: boolean;
  hasActiveSession: boolean;
  visibleAttention: IslandAttentionItem[];
  primarySession: IslandSessionItem | null;
};

export function isBlockingAttention(item: IslandAttentionItem): boolean {
  return (
    item.priority === "awaiting_approval" ||
    item.priority === "awaiting_question"
  );
}

export function deriveIslandInteraction(
  input: IslandInteractionInput,
): IslandInteractionState {
  const {
    sessions,
    attentionQueue,
    panelMode,
    mode,
    silenced,
    wakeSilenced,
    smartSuppress,
    recentlyActive,
  } = input;

  const visibleAttention = attentionQueue.filter(
    (item) => !(smartSuppress && item.isFocusedInWorkspace && isBlockingAttention(item)),
  );
  const hasBlockingAlert = visibleAttention.some(isBlockingAttention);
  const hasUnfocusedBlockingAlert = attentionQueue.some(
    (item) => !item.isFocusedInWorkspace && isBlockingAttention(item),
  );
  const hasNonBlockingAlert = visibleAttention.some(
    (item) => !isBlockingAttention(item),
  );
  const hasRunning = sessions.some((s) => s.phase === "running");
  const hasError = sessions.some((s) => s.phase === "error");
  const hasActiveSession = hasRunning || hasError || hasBlockingAlert;

  const primarySession =
    sessions.find(
      (s) =>
        s.phase === "waiting_approval" ||
        s.phase === "waiting_question" ||
        s.phase === "error",
    ) ??
    sessions.find((s) => s.phase === "running") ??
    sessions[0] ??
    null;

  if (panelMode !== "collapsed") {
    return {
      outerState: "expanded",
      hasRunning,
      hasError,
      hasBlockingAlert,
      hasUnfocusedBlockingAlert,
      hasNonBlockingAlert,
      hasActiveSession,
      visibleAttention,
      primarySession,
    };
  }

  if (hasBlockingAlert) {
    return {
      outerState: "expanded",
      hasRunning,
      hasError,
      hasBlockingAlert,
      hasUnfocusedBlockingAlert,
      hasNonBlockingAlert,
      hasActiveSession,
      visibleAttention,
      primarySession,
    };
  }

  if (silenced) {
    return {
      outerState: "hidden",
      hasRunning,
      hasError,
      hasBlockingAlert,
      hasUnfocusedBlockingAlert,
      hasNonBlockingAlert,
      hasActiveSession,
      visibleAttention,
      primarySession,
    };
  }

  if (mode === "quiet") {
    const showGrace =
      recentlyActive !== undefined ? recentlyActive : hasNonBlockingAlert;
    const showPeek = hasRunning || (showGrace && !wakeSilenced);
    return {
      outerState: showPeek ? "compact" : "hidden",
      hasRunning,
      hasError,
      hasBlockingAlert,
      hasUnfocusedBlockingAlert,
      hasNonBlockingAlert,
      hasActiveSession,
      visibleAttention,
      primarySession,
    };
  }

  if (wakeSilenced && !hasActiveSession) {
    return {
      outerState: "hidden",
      hasRunning,
      hasError,
      hasBlockingAlert,
      hasUnfocusedBlockingAlert,
      hasNonBlockingAlert,
      hasActiveSession,
      visibleAttention,
      primarySession,
    };
  }

  const outerState: IslandOuterState =
    hasActiveSession || hasNonBlockingAlert ? "compact" : "micro";

  return {
    outerState,
    hasRunning,
    hasError,
    hasBlockingAlert,
    hasUnfocusedBlockingAlert,
    hasNonBlockingAlert,
    hasActiveSession,
    visibleAttention,
    primarySession,
  };
}
