import { isExecuteTool } from "../../../integrations/harness/core/preview";
import type { FailedPrChecksSnapshot } from "../../inbox/model/githubPrChecks";
import { buildAttentionQueue } from "../../notifications/model/attentionQueue";
import { isSessionConversationFocused } from "../../notifications/model/approvalToast";
import { isInFlightSession } from "../../sessions/model/inFlight";
import {
  pendingQuestionsOf,
  sessionDisplayTitle,
  type Block,
  type Session,
} from "../../sessions/model/session";
import {
  formatShellCommandDisplay,
  isFailedStatus,
  toolCallLabel,
} from "../../sessions/model/transcriptActivity";
import { leafIds, type WorkspaceTab } from "../../workspace/model/layout";
import type {
  IslandAttentionItem,
  IslandQuestionField,
  IslandRecentProject,
  IslandSessionItem,
  IslandSessionPhase,
  IslandUsageSummary,
  IslandWorkspaceSnapshot,
} from "./types";

const MAX_TOOL_PREVIEW_CHARS = 400;
const MAX_SESSIONS = 24;
const MAX_RECENT_PROJECTS = 12;

function clipPreview(value: string | undefined, max = MAX_TOOL_PREVIEW_CHARS): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

function projectBaseName(cwd: string): string {
  const normalized = cwd.replace(/\\/g, "/").replace(/\/+$/, "");
  const index = normalized.lastIndexOf("/");
  return index >= 0 ? normalized.slice(index + 1) || normalized : normalized;
}

function sessionTimestamp(session: Session): number {
  for (let i = session.blocks.length - 1; i >= 0; i -= 1) {
    const block = session.blocks[i];
    const ts = block.startedAt ?? block.sentAt;
    if (ts != null) return ts;
  }
  return 0;
}

function latestToolBlock(blocks: readonly Block[]): Block | undefined {
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i];
    if (block.role === "tool" || block.role === "approval") return block;
  }
  return undefined;
}

function phaseForSession(
  session: Session,
  unseenFinishedIds: ReadonlySet<string>,
): IslandSessionPhase {
  if (session.blocks.some((b) => b.approval && !b.approval.decided)) {
    return "waiting_approval";
  }
  if (pendingQuestionsOf(session).length > 0) {
    return "waiting_question";
  }
  const lastBlock = session.blocks[session.blocks.length - 1];
  if (lastBlock && isFailedStatus(lastBlock.tool?.status)) {
    return "error";
  }
  if (isInFlightSession(session)) {
    return "running";
  }
  if (unseenFinishedIds.has(session.id)) {
    return "completed";
  }
  return "idle";
}

function compactActiveToolLabel(block: Block, cwd: string): string {
  const label = toolCallLabel(block, cwd);
  const isExecute =
    block.tool?.preview?.kind === "shell" ||
    isExecuteTool(block.tool?.kind, label);
  if (!isExecute) return label;
  const runPrefixed = label.match(/^Run\s+([\s\S]+)$/i);
  const commandText = runPrefixed ? runPrefixed[1] : label;
  const shell = formatShellCommandDisplay(commandText, cwd);
  if (!shell.text) return label;
  return runPrefixed ? `Run ${shell.text}` : shell.text;
}

function toolPreviewText(block: Block | undefined, cwd: string): string | undefined {
  if (!block) return undefined;
  const parts: string[] = [];
  if (block.tool?.preview?.path) parts.push(block.tool.preview.path);
  else if (block.tool?.preview?.query) parts.push(block.tool.preview.query);
  else if (block.tool?.preview?.title) parts.push(block.tool.preview.title);
  else if (block.tool?.title) parts.push(block.tool.title);
  else if (block.text) parts.push(block.text);
  const label = parts.join("\n").trim() || toolCallLabel(block, cwd);
  return clipPreview(label);
}

export function buildIslandWorkspaceSnapshot({
  sessions,
  tabs,
  unseenFinishedIds,
  failedPrChecks = [],
  activeTabId,
  activeSessionId,
  composerFocused,
  windowFocused,
  usageSummary,
  recentProjects = [],
  mascotByCwd,
  now = Date.now(),
}: {
  sessions: readonly Session[];
  tabs: readonly WorkspaceTab[];
  unseenFinishedIds: ReadonlySet<string>;
  failedPrChecks?: readonly FailedPrChecksSnapshot[];
  activeTabId: string;
  activeSessionId?: string;
  composerFocused: boolean;
  windowFocused: boolean;
  usageSummary?: IslandUsageSummary;
  recentProjects?: readonly IslandRecentProject[];
  mascotByCwd?: (cwd: string) => { name: string; color: string } | undefined;
  now?: number;
}): IslandWorkspaceSnapshot {
  const tabBySessionId = new Map<string, string>();
  for (const tab of tabs) {
    for (const leafId of leafIds(tab.layout)) {
      tabBySessionId.set(leafId, tab.id);
    }
  }

  const promptable = sessions.filter((s) => !s.ephemeral && !s.inboxAsk);
  const isFocusedSession = (sessionId: string): boolean =>
    windowFocused &&
    isSessionConversationFocused(
      sessionId,
      activeTabId,
      tabs as WorkspaceTab[],
      composerFocused,
    );

  const islandSessions: IslandSessionItem[] = promptable
    .slice(0, MAX_SESSIONS)
    .map((session) => {
      const targetId = session.orchestrationLeadId ?? session.id;
      const phase = phaseForSession(session, unseenFinishedIds);
      const pendingApproval = session.blocks.find(
        (b) => b.approval && !b.approval.decided,
      );
      const activeTool = pendingApproval ?? latestToolBlock(session.blocks);
      const mascot = mascotByCwd?.(session.cwd);
      const diffAdded = activeTool?.tool?.preview?.additions;
      const diffRemoved = activeTool?.tool?.preview?.deletions;
      return {
        id: session.id,
        source: "pulsecode",
        tabId: tabBySessionId.get(targetId),
        projectName: projectBaseName(session.cwd),
        cwd: session.cwd,
        title: sessionDisplayTitle(session.title, session.harness),
        harness: session.harness,
        mascotName: mascot?.name,
        mascotColor: mascot?.color,
        phase,
        activeToolLabel:
          phase === "running" || phase === "waiting_approval"
            ? clipPreview(activeTool ? compactActiveToolLabel(activeTool, session.cwd) : undefined, 120)
            : undefined,
        diffStats:
          typeof diffAdded === "number" || typeof diffRemoved === "number"
            ? { added: diffAdded ?? 0, removed: diffRemoved ?? 0 }
            : undefined,
        subagentCount: session.backgroundTasks?.length ?? 0,
        updatedAt: sessionTimestamp(session) || now,
        isFocusedInWorkspace: isFocusedSession(session.id),
      };
    });

  const rawQueue = buildAttentionQueue({
    sessions: promptable,
    tabs,
    unseenFinishedIds,
    failedPrChecks,
  });

  const attentionQueue: IslandAttentionItem[] = rawQueue.map((item) => {
    if (item.target.kind === "ci_pr") {
      return {
        id: item.id,
        priority: item.priority,
        title: item.title,
        subtitle: clipPreview(item.subtitle, 200) ?? item.subtitle,
        projectLabel: item.projectLabel,
        timestamp: item.timestamp,
        cwd: item.target.cwd,
        repo: item.target.repo,
        prNumber: item.target.number,
        isFocusedInWorkspace: false,
      };
    }

    const target = item.target;
    const session = promptable.find((s) => s.id === target.sessionId);
    const focused = isFocusedSession(target.sessionId);
    let requestId: number | undefined;
    let toolPreview: string | undefined;
    let questions: IslandQuestionField[] | undefined;

    if (session && item.priority === "awaiting_approval") {
      const prefix = `approval:${session.id}:`;
      const parsedId = Number(item.id.startsWith(prefix) ? item.id.slice(prefix.length) : "");
      if (Number.isFinite(parsedId)) {
        requestId = parsedId;
        const block = session.blocks.find(
          (b) => b.approval?.requestId === parsedId && !b.approval.decided,
        );
        toolPreview = toolPreviewText(block, session.cwd);
      }
    } else if (session && item.priority === "awaiting_question") {
      const prefix = `question:${session.id}:`;
      const parsedId = Number(item.id.startsWith(prefix) ? item.id.slice(prefix.length) : "");
      if (Number.isFinite(parsedId)) {
        requestId = parsedId;
        const prompt = pendingQuestionsOf(session).find((q) => q.requestId === parsedId);
        if (prompt) {
          questions = prompt.questions.map((q) => ({
            id: q.id,
            header: q.header,
            prompt: q.prompt,
            multiSelect: q.multiSelect,
            allowCustom: q.allowCustom,
            options: q.options.map((opt) => ({
              id: opt.id,
              label: opt.label,
              description: opt.description,
            })),
          }));
        }
      }
    }

    return {
      id: item.id,
      priority: item.priority,
      title: item.title,
      subtitle: clipPreview(item.subtitle, 200) ?? item.subtitle,
      projectLabel: item.projectLabel,
      timestamp: item.timestamp,
      sessionId: target.sessionId,
      tabId: target.tabId,
      cwd: target.projectCwd,
      requestId,
      toolPreview,
      questions,
      isFocusedInWorkspace: focused,
    };
  });

  return {
    windowLabel: "",
    windowFocused,
    sessions: islandSessions,
    attentionQueue,
    usageSummary,
    recentProjects: recentProjects.slice(0, MAX_RECENT_PROJECTS),
    activeSessionId,
    updatedAt: now,
  };
}
