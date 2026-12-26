import { router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState, Platform, type AppStateStatus } from "react-native";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { Storage } from "@/platform/storage";
import { showAlert } from "@/ui/alert";

import { InAppIslandPill } from "./InAppIslandPill";
import { useIslandPreferences } from "./islandPreferences";
import {
  deriveIslandSnapshot,
  type IslandPendingApproval,
  type IslandSessionItem,
} from "./islandState";
import {
  addNativeIslandActionListener,
  hasOverlayPermission,
  requestOverlayPermission,
  stopNativeIsland,
  syncNativeIsland,
} from "./nativeIsland";

const OVERLAY_PROMPT_KEY = "island.overlayPrompted.v1";

function openApprovalScreen(
  approval: {
    conversationId: string;
    requestId: number;
    taskId?: string;
    command?: string;
    expiresAt?: number;
    projectId?: string;
    sessionId?: string;
    monoId?: string;
  },
  intent?: "allow" | "deny",
) {
  const href: {
    pathname: string;
    params: Record<string, string | number | undefined>;
  } = {
    pathname: "/approval",
    params: {
      ...(approval.projectId ? { projectId: approval.projectId } : {}),
      ...(approval.sessionId ? { sessionId: approval.sessionId } : {}),
      ...(approval.monoId ? { monoId: approval.monoId } : {}),
      conversationId: approval.conversationId,
      requestId: approval.requestId,
      ...(approval.taskId ? { taskId: approval.taskId } : {}),
      ...(approval.command ? { command: approval.command } : {}),
      ...(approval.expiresAt !== undefined
        ? { expiresAt: approval.expiresAt }
        : {}),
      ...(intent ? { intent } : {}),
    },
  };
  router.push(href as unknown as Href);
}

function openSessionRoute(target: {
  projectId?: string;
  sessionId?: string;
  monoId?: string;
}) {
  if (target.monoId && target.projectId && target.sessionId) {
    router.push({
      pathname: "/session",
      params: { projectId: target.projectId, sessionId: target.sessionId },
    });
    return;
  }
  if (target.monoId) {
    router.push({
      pathname: "/mono/[monoId]",
      params: { monoId: target.monoId },
    });
    return;
  }
  if (target.projectId && target.sessionId) {
    router.push({
      pathname: "/project/[projectId]/session/[sessionId]",
      params: { projectId: target.projectId, sessionId: target.sessionId },
    });
  }
}

export function AgentIslandHost() {
  const connection = useConnection();
  const prefs = useIslandPreferences();
  const [appState, setAppState] = useState<AppStateStatus>(
    (AppState.currentState as AppStateStatus | undefined) ?? "active",
  );
  const commandRef = useRef(connection.command);
  useEffect(() => {
    commandRef.current = connection.command;
  });

  useEffect(() => {
    const sub = AppState.addEventListener("change", setAppState);
    return () => sub.remove();
  }, []);

  const snapshot = useMemo(
    () =>
      deriveIslandSnapshot(
        connection.catalog.sessions,
        connection.catalog.projects,
        connection.connected,
      ),
    [connection.catalog.sessions, connection.catalog.projects, connection.connected],
  );

  const handleOpenSession = useCallback((session: IslandSessionItem) => {
    openSessionRoute({
      projectId: session.projectId,
      sessionId: session.id,
      monoId: session.monoId,
    });
  }, []);

  const handleAllowApproval = useCallback((approval: IslandPendingApproval) => {
    // Preserve biometric verification via the dedicated /approval screen.
    openApprovalScreen(approval, "allow");
  }, []);

  const handleDenyApproval = useCallback((approval: IslandPendingApproval) => {
    void commandRef
      .current("session.respondApproval", {
        conversationId: approval.conversationId,
        requestId: approval.requestId,
        decision: "deny",
      })
      .catch((reason) => {
        showAlert(
          "Could not deny approval",
          reason instanceof Error ? reason.message : String(reason),
        );
      });
  }, []);

  const handleQuickPrompt = useCallback(
    (text: string) => {
      const target = snapshot.primarySession;
      if (target) {
        openSessionRoute({
          projectId: target.projectId,
          sessionId: target.id,
          monoId: target.monoId,
        });
        void commandRef
          .current("session.send", {
            projectId: target.projectId,
            sessionId: target.id,
            text,
          })
          .catch(() => {
            // If session.send isn't accepted in this state, user is already on the session screen.
          });
        return;
      }
      const firstProject = connection.catalog.projects[0];
      if (firstProject) {
        router.push({
          pathname: "/project/[projectId]",
          params: { projectId: firstProject.id },
        });
      }
    },
    [snapshot.primarySession, connection.catalog.projects],
  );

  // Sync Android native Foreground Service (Ongoing Notification + System-Wide Overlay).
  useEffect(() => {
    if (Platform.OS !== "android") return;

    const isActive = snapshot.status !== "idle" && snapshot.status !== "disconnected";
    const isBackground = appState !== "active";
    const wantService =
      prefs.enabled &&
      connection.connected &&
      (prefs.ongoingNotification || prefs.systemOverlay) &&
      (prefs.mode === "always" ? true : isBackground && isActive);

    if (!wantService) {
      stopNativeIsland();
      return;
    }

    const approval = snapshot.pendingApproval;
    syncNativeIsland({
      status: snapshot.status,
      headline: snapshot.headline,
      subline: snapshot.subline,
      runningCount: snapshot.runningCount,
      approvalCount: snapshot.approvalCount,
      showNotification: prefs.ongoingNotification,
      showOverlay: prefs.systemOverlay && (isBackground || prefs.mode === "always"),
      projectId: approval?.projectId ?? snapshot.primarySession?.projectId,
      sessionId: approval?.sessionId ?? snapshot.primarySession?.id,
      monoId: approval?.monoId ?? snapshot.primarySession?.monoId,
      conversationId: approval?.conversationId,
      requestId: approval?.requestId,
      taskId: approval?.taskId,
      command: approval?.command,
      expiresAt: approval?.expiresAt,
    });
  }, [
    appState,
    connection.connected,
    prefs.enabled,
    prefs.mode,
    prefs.ongoingNotification,
    prefs.systemOverlay,
    snapshot,
  ]);

  // Stop service on unmount (e.g., disconnect/unpair).
  useEffect(() => {
    if (Platform.OS !== "android") return;
    return () => stopNativeIsland();
  }, []);

  // Ask once on Android for "Display over other apps" permission so the outside-app overlay works.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    if (!prefs.enabled || !prefs.systemOverlay || !connection.connected) return;
    let cancelled = false;
    try {
      if (Storage.getItemSync(OVERLAY_PROMPT_KEY) === "1") return;
    } catch {
      return;
    }
    void hasOverlayPermission().then((granted) => {
      if (cancelled || granted) return;
      void Storage.setItem(OVERLAY_PROMPT_KEY, "1");
      Alert.alert(
        "Allow Dynamic Island overlay",
        "To show active agents and approvals over other apps, allow PulseCode to display over other apps.",
        [
          { text: "Not now", style: "cancel" },
          { text: "Allow", onPress: () => void requestOverlayPermission() },
        ],
      );
    });
    return () => {
      cancelled = true;
    };
  }, [connection.connected, prefs.enabled, prefs.systemOverlay]);

  // Handle native notification / overlay button taps.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    return addNativeIslandActionListener((event) => {
      if (
        event.action === "ALLOW" &&
        event.conversationId &&
        typeof event.requestId === "number"
      ) {
        openApprovalScreen(
          {
            conversationId: event.conversationId,
            requestId: event.requestId,
            taskId: event.taskId,
            command: event.command,
            expiresAt: event.expiresAt,
            projectId: event.projectId,
            sessionId: event.sessionId,
            monoId: event.monoId,
          },
          "allow",
        );
        return;
      }
      if (
        event.action === "DENY" &&
        event.conversationId &&
        typeof event.requestId === "number"
      ) {
        void commandRef
          .current("session.respondApproval", {
            conversationId: event.conversationId,
            requestId: event.requestId,
            decision: "deny",
          })
          .catch(() => {});
        return;
      }
      if (event.action === "OPEN") {
        openSessionRoute({
          projectId: event.projectId,
          sessionId: event.sessionId,
          monoId: event.monoId,
        });
      }
    });
  }, []);

  const isActive = snapshot.status !== "idle" && snapshot.status !== "disconnected";
  const [recentlyActive, setRecentlyActive] = useState(false);
  const wasActiveRef = useRef(isActive);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isActive) {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      wasActiveRef.current = true;
      setRecentlyActive(true);
      return;
    }
    if (wasActiveRef.current) {
      wasActiveRef.current = false;
      hideTimerRef.current = setTimeout(() => {
        setRecentlyActive(false);
        hideTimerRef.current = null;
      }, 5_000);
    }
    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [isActive]);

  const showInAppPill =
    prefs.enabled &&
    appState === "active" &&
    connection.connected &&
    (prefs.mode === "always" || isActive || recentlyActive);

  if (!showInAppPill) return null;

  return (
    <InAppIslandPill
      snapshot={snapshot}
      onOpenSession={handleOpenSession}
      onAllowApproval={handleAllowApproval}
      onDenyApproval={handleDenyApproval}
      onQuickPrompt={handleQuickPrompt}
    />
  );
}
