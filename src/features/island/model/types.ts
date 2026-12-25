import type { UserQuestionReply } from "../../sessions/model/userQuestion";

export type IslandMode = "persistent" | "quiet";
export type IslandDisplayLevel = "dormant" | "compact" | "visible";
export type IslandOuterState = "hidden" | "micro" | "compact" | "expanded";
export type IslandAnimationTier = "standard" | "reduced";

export type IslandSessionPhase =
  | "running"
  | "waiting_approval"
  | "waiting_question"
  | "error"
  | "completed"
  | "idle";

export type IslandDiffStats = {
  added: number;
  removed: number;
};

export type IslandSessionItem = {
  id: string;
  source: "pulsecode" | "external";
  windowLabel?: string;
  tabId?: string;
  projectName: string;
  cwd: string;
  title: string;
  harness: string;
  mascotName?: string;
  mascotColor?: string;
  phase: IslandSessionPhase;
  activeToolLabel?: string;
  diffStats?: IslandDiffStats;
  subagentCount: number;
  updatedAt: number;
  isFocusedInWorkspace: boolean;
};

export type IslandQuestionOption = {
  id: string;
  label: string;
  description?: string;
};

export type IslandQuestionField = {
  id: string;
  header?: string;
  prompt: string;
  multiSelect: boolean;
  allowCustom: boolean;
  options: IslandQuestionOption[];
};

export type IslandAttentionPriority =
  | "awaiting_approval"
  | "awaiting_question"
  | "ci_failed"
  | "completed_unread";

export type IslandAttentionItem = {
  id: string;
  priority: IslandAttentionPriority;
  title: string;
  subtitle: string;
  projectLabel: string;
  timestamp: number;
  windowLabel?: string;
  sessionId?: string;
  tabId?: string;
  cwd: string;
  requestId?: number;
  toolPreview?: string;
  questions?: IslandQuestionField[];
  repo?: string;
  prNumber?: number;
  isFocusedInWorkspace: boolean;
};

export type IslandUsageSummary = {
  provider: string;
  label: string;
  usedPercent: number;
  resetAt?: number;
};

export type IslandRecentProject = {
  cwd: string;
  name: string;
  defaultHarness?: string;
};

export type IslandWorkspaceSnapshot = {
  windowLabel: string;
  windowFocused: boolean;
  sessions: IslandSessionItem[];
  attentionQueue: IslandAttentionItem[];
  usageSummary?: IslandUsageSummary;
  recentProjects: IslandRecentProject[];
  activeSessionId?: string;
  updatedAt: number;
};

export type IslandSnapshot = {
  sessions: IslandSessionItem[];
  attentionQueue: IslandAttentionItem[];
  usageSummary?: IslandUsageSummary;
  recentProjects: IslandRecentProject[];
  activeSessionId?: string;
  displayLevel: IslandDisplayLevel;
  mode: IslandMode;
  enabled: boolean;
  healthy: boolean;
  silenced: boolean;
  isWayland: boolean;
  updatedAt: number;
};

export type IslandDeliveryState = {
  enabled: boolean;
  healthy: boolean;
  silenced: boolean;
  activeAndUnsilenced: boolean;
  isWayland: boolean;
};

export type IslandDisplayInfo = {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scaleFactor: number;
  isPrimary: boolean;
};

export type IslandDropFile = {
  path: string;
  name: string;
  size: number;
  isDir: boolean;
};

export type IslandAction =
  | {
      kind: "respondApproval";
      windowLabel?: string;
      sessionId: string;
      requestId: number;
      decision: "allow" | "deny";
      feedback?: string;
    }
  | {
      kind: "answerQuestion";
      windowLabel?: string;
      sessionId: string;
      requestId: number;
      reply: UserQuestionReply;
    }
  | {
      kind: "focusSession";
      windowLabel?: string;
      sessionId: string;
      tabId?: string;
      cwd: string;
    }
  | {
      kind: "focusCiPr";
      windowLabel?: string;
      cwd: string;
      repo: string;
      number: number;
    }
  | {
      kind: "dismissAttention";
      windowLabel?: string;
      id: string;
    }
  | {
      kind: "attachFiles";
      windowLabel?: string;
      sessionId: string;
      paths: string[];
    }
  | {
      kind: "quickLaunch";
      windowLabel?: string;
      prompt: string;
      cwd: string;
      harness: string;
      model?: string;
      draft: boolean;
      attachmentPaths: string[];
      reveal: boolean;
    };

export type IslandActionEnvelope = {
  actionId: string;
  action: IslandAction;
};
