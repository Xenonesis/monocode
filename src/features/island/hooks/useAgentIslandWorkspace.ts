import { useEffect, useRef, useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { projectKey, projectName } from "../../../shared/lib/paths";
import type { ApprovalDecision } from "../../../integrations/harness/core/types";
import type { FailedPrChecksSnapshot } from "../../inbox/model/githubPrChecks";
import { isNotificationWindowFocused } from "../../notifications/model/notifications";
import { pendingApprovalNoticesForSession } from "../../notifications/model/approvalToast";
import { listPulseAgents, pulseAgentLook } from "../../pulses/model/mono";
import {
  getAllRateLimits,
  subscribeRateLimits,
} from "../../providers/model/rateLimitsCache";
import type { RecentProject } from "../../projects/model/recents";
import { pendingQuestionsOf, type Session } from "../../sessions/model/session";
import type { UserQuestionReply } from "../../sessions/model/userQuestion";
import type { WorkspaceTab } from "../../workspace/model/layout";
import { applyIslandDeliveryState } from "../model/delivery";
import {
  ISLAND_PREFS_CHANGE_EVENT,
  loadIslandDisplayTarget,
  loadIslandEnabled,
  loadIslandMode,
} from "../model/preferences";
import type {
  IslandActionEnvelope,
  IslandDeliveryState,
  IslandUsageSummary,
} from "../model/types";
import { buildIslandWorkspaceSnapshot } from "../model/workspaceBridge";

const PUBLISH_THROTTLE_MS = 150;

function pickUsageSummary(): IslandUsageSummary | undefined {
  const all = getAllRateLimits();
  let best: IslandUsageSummary | undefined;
  for (const entry of Object.values(all)) {
    if (entry.status !== "ok") continue;
    const candidates: Array<{ label: string; window: typeof entry.session }> = [
      { label: "5h", window: entry.session },
      { label: "7d", window: entry.weekly },
      { label: "30d", window: entry.monthly },
    ];
    for (const { label, window } of candidates) {
      if (!window || !Number.isFinite(window.usedPercent)) continue;
      if (!best || window.usedPercent > best.usedPercent) {
        best = {
          provider: entry.provider,
          label,
          usedPercent: window.usedPercent,
          resetAt: window.resetsAt ?? undefined,
        };
      }
    }
  }
  return best;
}

export function useAgentIslandWorkspace({
  sessions,
  sessionsRef,
  tabs,
  unseenFinishedIds,
  failedPrChecks,
  activeTabId,
  activeSessionId,
  composerFocused,
  recents,
  onApproval,
  onDenyFeedback,
  onQuestionReply,
  onFocusSession,
  onFocusCiPr,
}: {
  sessions: readonly Session[];
  sessionsRef: { current: readonly Session[] };
  tabs: readonly WorkspaceTab[];
  unseenFinishedIds: ReadonlySet<string>;
  failedPrChecks: readonly FailedPrChecksSnapshot[];
  activeTabId: string;
  activeSessionId?: string;
  composerFocused: boolean;
  recents: readonly RecentProject[];
  onApproval: (sessionId: string, requestId: number, decision: ApprovalDecision) => void;
  onDenyFeedback: (sessionId: string, feedback: string) => void;
  onQuestionReply: (sessionId: string, requestId: number, reply: UserQuestionReply) => void;
  onFocusSession: (sessionId: string, tabId?: string) => void;
  onFocusCiPr: (cwd: string, repo: string, number: number) => void;
}) {
  const rateLimitsVersion = useSyncExternalStore(
    subscribeRateLimits,
    getAllRateLimits,
    getAllRateLimits,
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handlersRef = useRef({
    onApproval,
    onDenyFeedback,
    onQuestionReply,
    onFocusSession,
    onFocusCiPr,
  });
  handlersRef.current = {
    onApproval,
    onDenyFeedback,
    onQuestionReply,
    onFocusSession,
    onFocusCiPr,
  };

  useEffect(() => {
    const syncPrefs = () => {
      void invoke("agent_island_set_mode", { mode: loadIslandMode() }).catch(
        () => undefined,
      );
      void invoke("agent_island_set_display_target", {
        target: loadIslandDisplayTarget(),
      }).catch(() => undefined);
      void invoke("agent_island_set_enabled", {
        enabled: loadIslandEnabled(true),
      }).catch(() => undefined);
    };
    syncPrefs();
    window.addEventListener(ISLAND_PREFS_CHANGE_EVENT, syncPrefs);
    return () => window.removeEventListener(ISLAND_PREFS_CHANGE_EVENT, syncPrefs);
  }, []);

  useEffect(() => {
    let disposed = false;
    void invoke<IslandDeliveryState>("agent_island_get_delivery_state")
      .then((state) => {
        if (!disposed) applyIslandDeliveryState(state);
      })
      .catch(() => undefined);

    let unlisten: (() => void) | undefined;
    void listen<IslandDeliveryState>("agent_island_delivery", (event) => {
      if (!disposed) applyIslandDeliveryState(event.payload);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    const handleEnvelope = async (envelope: IslandActionEnvelope) => {
      const { actionId, action } = envelope;
      const ack = (ok: boolean, error?: string) =>
        void invoke("agent_island_ack_action", {
          actionId,
          ok,
          error: error ?? null,
        }).catch(() => undefined);

      try {
        const current = handlersRef.current;
        if (action.kind === "respondApproval") {
          const live = sessionsRef.current.find((s) => s.id === action.sessionId);
          if (!live || live.worktreeRemoved) {
            ack(false, "Session is no longer available.");
            return;
          }
          const pending = pendingApprovalNoticesForSession(live).find(
            (n) => n.kind === "approval" && n.requestId === action.requestId,
          );
          if (!pending) {
            ack(false, "Already answered in workspace.");
            return;
          }
          current.onApproval(live.id, pending.requestId, action.decision);
          if (action.decision === "deny" && action.feedback?.trim()) {
            current.onDenyFeedback(live.id, action.feedback.trim());
          }
          ack(true);
          return;
        }
        if (action.kind === "answerQuestion") {
          const live = sessionsRef.current.find((s) => s.id === action.sessionId);
          if (!live || live.worktreeRemoved) {
            ack(false, "Session is no longer available.");
            return;
          }
          const question = pendingQuestionsOf(live).find(
            (q) => q.requestId === action.requestId,
          );
          if (!question) {
            ack(false, "This question was already answered.");
            return;
          }
          current.onQuestionReply(live.id, question.requestId, action.reply);
          ack(true);
          return;
        }
        if (action.kind === "focusSession") {
          current.onFocusSession(action.sessionId, action.tabId);
          ack(true);
          return;
        }
        if (action.kind === "focusCiPr") {
          current.onFocusCiPr(action.cwd, action.repo, action.number);
          ack(true);
          return;
        }
        ack(true);
      } catch (err) {
        ack(false, err instanceof Error ? err.message : String(err));
      }
    };

    void listen<IslandActionEnvelope>("agent_island_action", (event) => {
      if (!disposed) void handleEnvelope(event.payload);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [sessionsRef]);

  useEffect(() => {
    const publish = () => {
      const agents = listPulseAgents();
      const snapshot = buildIslandWorkspaceSnapshot({
        sessions,
        tabs,
        unseenFinishedIds,
        failedPrChecks,
        activeTabId,
        activeSessionId,
        composerFocused,
        windowFocused: isNotificationWindowFocused(),
        usageSummary: pickUsageSummary(),
        recentProjects: recents.map((r) => ({
          cwd: r.path,
          name: projectName(r.path),
        })),
        mascotByCwd: (cwd) => {
          const key = projectKey(cwd);
          const agent = agents.find((a) =>
            a.projects.some((p) => projectKey(p) === key),
          );
          if (!agent) return undefined;
          const look = pulseAgentLook(agent);
          return { name: look.name, color: look.color };
        },
      });
      void invoke("agent_island_sync_workspace", { snapshot }).catch(() => undefined);
    };

    const hasUrgent = sessions.some(
      (s) =>
        s.blocks.some((b) => b.approval && !b.approval.decided) ||
        pendingQuestionsOf(s).length > 0,
    );

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }

    if (hasUrgent) {
      publish();
      return;
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = undefined;
      publish();
    }, PUBLISH_THROTTLE_MS);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = undefined;
      }
    };
  }, [
    activeSessionId,
    activeTabId,
    composerFocused,
    failedPrChecks,
    rateLimitsVersion,
    recents,
    sessions,
    tabs,
    unseenFinishedIds,
  ]);
}
