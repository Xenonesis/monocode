import type { Approval, Project, SessionSummary } from "@/features/workspace/types";

export type IslandStatus =
  | "disconnected"
  | "approval"
  | "question"
  | "running"
  | "idle";

export type IslandSessionItem = {
  id: string;
  projectId: string;
  monoId?: string;
  title: string;
  projectName?: string;
  busy: boolean;
  waiting?: SessionSummary["waiting"];
  statusText: string;
};

export type IslandPendingApproval = {
  conversationId: string;
  requestId: number;
  taskId: string;
  command: string;
  expiresAt?: number;
  projectId: string;
  sessionId: string;
  monoId?: string;
  sessionTitle: string;
};

export type IslandSnapshot = {
  status: IslandStatus;
  runningCount: number;
  approvalCount: number;
  headline: string;
  subline: string;
  primarySession: IslandSessionItem | null;
  pendingApproval: IslandPendingApproval | null;
  activeSessions: IslandSessionItem[];
};

function approvalsFor(session: SessionSummary): Approval[] {
  if (Array.isArray(session.approvals) && session.approvals.length > 0) {
    return session.approvals;
  }
  return session.approval ? [session.approval] : [];
}

function toSessionItem(
  session: SessionSummary,
  projectName?: string,
): IslandSessionItem {
  const statusText =
    session.waiting === "approval"
      ? "Needs approval"
      : session.waiting
        ? "Waiting for input"
        : session.busy
          ? "Running"
          : "Idle";
  return {
    id: session.id,
    projectId: session.projectId,
    ...(session.monoId ? { monoId: session.monoId } : {}),
    title: session.title || "Session",
    ...(projectName ? { projectName } : {}),
    busy: Boolean(session.busy),
    waiting: session.waiting,
    statusText,
  };
}

export function deriveIslandSnapshot(
  sessions: readonly SessionSummary[],
  projects: readonly Project[],
  connected: boolean,
): IslandSnapshot {
  if (!connected) {
    return {
      status: "disconnected",
      runningCount: 0,
      approvalCount: 0,
      headline: "PulseCode offline",
      subline: "Waiting for desktop",
      primarySession: null,
      pendingApproval: null,
      activeSessions: [],
    };
  }

  const projectNames = new Map(projects.map((p) => [p.id, p.name]));

  const approvalSessions: SessionSummary[] = [];
  const questionSessions: SessionSummary[] = [];
  const runningSessions: SessionSummary[] = [];

  for (const session of sessions) {
    if (session.waiting === "approval") {
      approvalSessions.push(session);
    } else if (session.waiting) {
      questionSessions.push(session);
    } else if (session.busy) {
      runningSessions.push(session);
    }
  }

  const ordered = [...approvalSessions, ...questionSessions, ...runningSessions];
  const activeSessions = ordered
    .slice(0, 4)
    .map((s) => toSessionItem(s, projectNames.get(s.projectId)));

  let pendingApproval: IslandPendingApproval | null = null;
  let approvalCount = 0;
  for (const session of approvalSessions) {
    const list = approvalsFor(session);
    approvalCount += Math.max(1, list.length);
    if (!pendingApproval) {
      const first = list[0];
      if (first && typeof first.requestId === "number") {
        pendingApproval = {
          conversationId: session.monoId ? `mono:${session.monoId}` : session.id,
          requestId: first.requestId,
          taskId: first.taskId || first.title || `approval-${first.requestId}`,
          command: first.command || first.title || "Tool approval",
          ...(typeof first.expiresAt === "number"
            ? { expiresAt: first.expiresAt }
            : {}),
          projectId: session.projectId,
          sessionId: session.id,
          ...(session.monoId ? { monoId: session.monoId } : {}),
          sessionTitle: session.title || "Session",
        };
      }
    }
  }

  const runningCount = runningSessions.length;
  const primarySession = activeSessions[0] ?? null;

  if (approvalCount > 0) {
    return {
      status: "approval",
      runningCount,
      approvalCount,
      headline:
        approvalCount === 1
          ? "Approval needed"
          : `${approvalCount} approvals needed`,
      subline:
        pendingApproval?.command ||
        primarySession?.title ||
        "Review tool request",
      primarySession,
      pendingApproval,
      activeSessions,
    };
  }

  if (questionSessions.length > 0) {
    return {
      status: "question",
      runningCount,
      approvalCount: 0,
      headline:
        questionSessions.length === 1
          ? "Agent has a question"
          : `${questionSessions.length} agents waiting`,
      subline: primarySession?.title || "Tap to respond",
      primarySession,
      pendingApproval: null,
      activeSessions,
    };
  }

  if (runningCount > 0) {
    return {
      status: "running",
      runningCount,
      approvalCount: 0,
      headline:
        runningCount === 1
          ? primarySession?.title || "Agent running"
          : `${runningCount} agents running`,
      subline:
        primarySession?.projectName ||
        (runningCount === 1 ? "Working on desktop" : primarySession?.title || ""),
      primarySession,
      pendingApproval: null,
      activeSessions,
    };
  }

  return {
    status: "idle",
    runningCount: 0,
    approvalCount: 0,
    headline: "PulseCode",
    subline: "Agents idle",
    primarySession: null,
    pendingApproval: null,
    activeSessions: [],
  };
}
