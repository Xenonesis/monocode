import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { stageShelfFiles } from "../model/dropShelf";
import {
  getIslandEnergyMode,
  islandHoverPollMs,
  shouldSilenceAfterWake,
} from "../model/energyPolicy";
import {
  deriveIslandInteraction,
  IDLE_HIDE_DELAY_MS,
  isBlockingAttention,
  type IslandPanelMode,
} from "../model/islandInteraction";
import {
  ISLAND_PREFS_CHANGE_EVENT,
  loadIslandPreferences,
  type IslandPreferences,
} from "../model/preferences";
import type {
  IslandAction,
  IslandDropFile,
  IslandSnapshot,
} from "../model/types";
import { BlockingOverlay } from "./BlockingOverlay";
import { CollapsedPill } from "./CollapsedPill";
import { FileDropShelf } from "./FileDropShelf";
import { HoverSessionList } from "./HoverSessionList";
import { QuickPromptPanel } from "./QuickPromptPanel";

const EMPTY_SNAPSHOT: IslandSnapshot = {
  sessions: [],
  attentionQueue: [],
  recentProjects: [],
  displayLevel: "compact",
  mode: "quiet",
  enabled: true,
  healthy: true,
  silenced: false,
  isWayland: false,
  updatedAt: 0,
};

export function AgentIslandApp() {
  const [snapshot, setSnapshot] = useState<IslandSnapshot>(EMPTY_SNAPSHOT);
  const [prefs, setPrefs] = useState<IslandPreferences>(() =>
    loadIslandPreferences(true),
  );
  const [panelMode, setPanelMode] = useState<IslandPanelMode>("collapsed");
  const [overlayIndex, setOverlayIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wakeSilenced, setWakeSilenced] = useState(false);
  const [shelfFiles, setShelfFiles] = useState<IslandDropFile[]>([]);
  const [shelfTargetSessionId, setShelfTargetSessionId] = useState<string | undefined>(undefined);
  const [shelfStatus, setShelfStatus] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [quickPromptFocusNonce, setQuickPromptFocusNonce] = useState(0);
  const [recentlyActive, setRecentlyActive] = useState(false);
  const [hovered, setHovered] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastTickRef = useRef(Date.now());
  const wakeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shelfTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const prevRunningRef = useRef(false);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const initializedAlertsRef = useRef(false);
  const ignoreCursorRef = useRef<boolean | null>(null);
  const outerStateRef = useRef<string>("micro");
  const shelfFilesRef = useRef<IslandDropFile[]>([]);
  shelfFilesRef.current = shelfFiles;

  const setIgnoreCursor = useCallback((ignore: boolean) => {
    if (ignoreCursorRef.current === ignore) return;
    ignoreCursorRef.current = ignore;
    void invoke("agent_island_set_ignore_cursor", { ignore }).catch(() => undefined);
  }, []);

  const setFocusable = useCallback((focusable: boolean) => {
    void invoke("agent_island_set_focusable", { focusable }).catch(() => undefined);
  }, []);

  // Refresh state & subscribe to Rust hub events.
  useEffect(() => {
    let disposed = false;
    void invoke<IslandSnapshot>("agent_island_get_state")
      .then((initial) => {
        if (!disposed) setSnapshot(initial);
      })
      .catch(() => undefined);

    const unlisteners: Array<() => void> = [];
    void listen<IslandSnapshot>("agent_island_state", (event) => {
      if (!disposed) setSnapshot(event.payload);
    }).then((unlisten) => {
      if (disposed) unlisten();
      else unlisteners.push(unlisten);
    });

    void listen("agent_island_quick_prompt", () => {
      if (disposed) return;
      setError(null);
      setShelfStatus(null);
      setIgnoreCursor(false);
      setPanelMode("quickPrompt");
      setQuickPromptFocusNonce((n) => n + 1);
    }).then((unlisten) => {
      if (disposed) unlisten();
      else unlisteners.push(unlisten);
    });

    // Visible-Island file drop shelf only: never wake from Quiet/hidden mode.
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (disposed || outerStateRef.current === "hidden") return;
        const type = event.payload.type;
        if (type === "leave") {
          setDragOver(false);
          if (shelfFilesRef.current.length === 0) {
            setPanelMode((current) => (current === "drop" ? "collapsed" : current));
          }
          return;
        }
        if (type === "enter" || type === "over") {
          setIgnoreCursor(false);
          setDragOver(true);
          setShelfStatus(null);
          setPanelMode("drop");
          return;
        }
        if (type !== "drop") return;
        setDragOver(false);
        const paths = event.payload.paths ?? [];
        if (paths.length === 0) {
          setError("This drag did not provide a local file path.");
          return;
        }
        void invoke<IslandDropFile[]>("agent_island_inspect_files", { paths })
          .then((infos) => {
            if (disposed) return;
            const result = stageShelfFiles(shelfFilesRef.current, infos);
            setShelfFiles(result.files);
            setError(result.error);
            setPanelMode("drop");
          })
          .catch((err) => {
            if (!disposed) {
              setError(err instanceof Error ? err.message : String(err));
            }
          });
      })
      .then((unlisten) => {
        if (disposed) unlisten();
        else unlisteners.push(unlisten);
      })
      .catch(() => undefined);

    const syncPrefs = () => setPrefs(loadIslandPreferences(true));
    window.addEventListener("storage", syncPrefs);
    window.addEventListener(ISLAND_PREFS_CHANGE_EVENT, syncPrefs);

    return () => {
      disposed = true;
      for (const unlisten of unlisteners) unlisten();
      window.removeEventListener("storage", syncPrefs);
      window.removeEventListener(ISLAND_PREFS_CHANGE_EVENT, syncPrefs);
    };
  }, []);

  const hasRunning = useMemo(
    () => snapshot.sessions.some((s) => s.phase === "running"),
    [snapshot.sessions],
  );
  const nonBlockingAlertKey = useMemo(
    () =>
      snapshot.attentionQueue
        .filter((item) => !isBlockingAttention(item))
        .map((item) => item.id)
        .join("|"),
    [snapshot.attentionQueue],
  );

  // Show while work is running and briefly after finishing or receiving a new alert,
  // then auto-hide when idle in Quiet mode (unless hovered or expanded).
  useEffect(() => {
    const clearHideTimer = () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = undefined;
      }
    };
    const scheduleHide = () => {
      clearHideTimer();
      hideTimerRef.current = setTimeout(() => {
        hideTimerRef.current = undefined;
        setRecentlyActive(false);
      }, IDLE_HIDE_DELAY_MS);
    };

    const currentIds = nonBlockingAlertKey ? nonBlockingAlertKey.split("|") : [];
    let hasNewAlert = false;
    if (!initializedAlertsRef.current) {
      if (snapshot.updatedAt > 0 || currentIds.length > 0) {
        seenAlertIdsRef.current = new Set(currentIds);
        initializedAlertsRef.current = true;
      }
    } else {
      for (const id of currentIds) {
        if (!seenAlertIdsRef.current.has(id)) {
          hasNewAlert = true;
          seenAlertIdsRef.current.add(id);
        }
      }
      if (currentIds.length === 0) {
        seenAlertIdsRef.current.clear();
      }
    }

    if (hasRunning) {
      clearHideTimer();
      prevRunningRef.current = true;
      setRecentlyActive(true);
      return;
    }

    const justFinished = prevRunningRef.current;
    prevRunningRef.current = false;

    if (justFinished || hasNewAlert) {
      setRecentlyActive(true);
      if (!hovered && panelMode === "collapsed") {
        scheduleHide();
      } else {
        clearHideTimer();
      }
      return;
    }

    if (!recentlyActive) {
      clearHideTimer();
      return;
    }

    if (hovered || panelMode !== "collapsed") {
      clearHideTimer();
    } else if (!hideTimerRef.current) {
      scheduleHide();
    }
  }, [hasRunning, hovered, nonBlockingAlertKey, panelMode, recentlyActive, snapshot.updatedAt]);

  const derived = useMemo(
    () =>
      deriveIslandInteraction({
        sessions: snapshot.sessions,
        attentionQueue: snapshot.attentionQueue,
        panelMode,
        mode: prefs.mode,
        silenced: snapshot.silenced,
        wakeSilenced,
        smartSuppress: prefs.smartSuppress,
        recentlyActive,
      }),
    [
      panelMode,
      prefs.mode,
      prefs.smartSuppress,
      recentlyActive,
      snapshot.attentionQueue,
      snapshot.sessions,
      snapshot.silenced,
      wakeSilenced,
    ],
  );
  outerStateRef.current = derived.outerState;

  useEffect(() => {
    if (!shelfTargetSessionId) {
      setShelfTargetSessionId(
        snapshot.activeSessionId ?? snapshot.sessions[0]?.id,
      );
    } else if (
      snapshot.sessions.length > 0 &&
      !snapshot.sessions.some((s) => s.id === shelfTargetSessionId)
    ) {
      setShelfTargetSessionId(
        snapshot.activeSessionId ?? snapshot.sessions[0]?.id,
      );
    }
  }, [shelfTargetSessionId, snapshot.activeSessionId, snapshot.sessions]);

  // Sync mode/display target into Rust hub when preferences change.
  useEffect(() => {
    void invoke("agent_island_set_mode", { mode: prefs.mode }).catch(() => undefined);
  }, [prefs.mode]);

  useEffect(() => {
    void invoke("agent_island_set_display_target", {
      target: prefs.displayTarget,
    }).catch(() => undefined);
  }, [prefs.displayTarget]);

  const blockingItems = useMemo(
    () => derived.visibleAttention.filter(isBlockingAttention),
    [derived.visibleAttention],
  );
  const overlayItems = useMemo(
    () => (blockingItems.length > 0 ? blockingItems : derived.visibleAttention),
    [blockingItems, derived.visibleAttention],
  );

  // Clear stale overlay errors when the attention queue shifts.
  useEffect(() => {
    if (error && overlayItems.length === 0) setError(null);
    if (overlayIndex >= overlayItems.length && overlayItems.length > 0) {
      setOverlayIndex(overlayItems.length - 1);
    }
  }, [error, overlayIndex, overlayItems.length]);

  const handleDispatch = useCallback(
    async (action: IslandAction) => {
      setBusy(true);
      setError(null);
      try {
        await invoke("agent_island_dispatch", { action });
        if (action.kind === "focusSession" || action.kind === "focusCiPr") {
          setPanelMode("collapsed");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  // Progressive Esc: expanded -> compact -> silenced (30s).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setFocusable(false);
      if (panelMode !== "collapsed") {
        setPanelMode("collapsed");
        return;
      }
      void invoke("agent_island_esc").catch(() => undefined);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panelMode, setFocusable]);

  // Adaptive energy hover poll & post-sleep wake silence detector.
  const energyMode = useMemo(
    () => getIslandEnergyMode(snapshot.sessions, derived.outerState),
    [derived.outerState, snapshot.sessions],
  );

  useEffect(() => {
    if (derived.outerState === "expanded") {
      setIgnoreCursor(false);
    } else if (derived.outerState === "hidden") {
      setIgnoreCursor(true);
    }
    const intervalMs = islandHoverPollMs(energyMode);
    const timer = window.setInterval(() => {
      const now = Date.now();
      if (shouldSilenceAfterWake(lastTickRef.current, now)) {
        setWakeSilenced(true);
        if (wakeTimerRef.current) clearTimeout(wakeTimerRef.current);
        wakeTimerRef.current = setTimeout(() => setWakeSilenced(false), 10_000);
      }
      lastTickRef.current = now;

      if (derived.outerState === "expanded") {
        setIgnoreCursor(false);
        return;
      }
      if (derived.outerState === "hidden") {
        setIgnoreCursor(true);
        return;
      }
      void invoke<boolean>("agent_island_is_cursor_over", { marginPx: 6 })
        .then((over) => {
          setIgnoreCursor(!over);
          if (over) {
            void invoke("agent_island_cursor_enter").catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }, intervalMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [derived.outerState, energyMode, setIgnoreCursor]);

  useEffect(
    () => () => {
      if (wakeTimerRef.current) clearTimeout(wakeTimerRef.current);
      if (shelfTimerRef.current) clearTimeout(shelfTimerRef.current);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    },
    [],
  );

  const openQuickPrompt = useCallback(() => {
    setError(null);
    setShelfStatus(null);
    setIgnoreCursor(false);
    setPanelMode("quickPrompt");
    setQuickPromptFocusNonce((n) => n + 1);
  }, [setIgnoreCursor]);

  const handleAttachShelf = useCallback(async () => {
    const target =
      snapshot.sessions.find((s) => s.id === shelfTargetSessionId) ??
      snapshot.sessions[0];
    if (!target || shelfFiles.length === 0) return;
    setBusy(true);
    setError(null);
    setShelfStatus(null);
    try {
      await invoke("agent_island_dispatch", {
        action: {
          kind: "attachFiles",
          windowLabel: target.windowLabel,
          sessionId: target.id,
          paths: shelfFiles.map((f) => f.path),
        } satisfies IslandAction,
      });
      const count = shelfFiles.length;
      setShelfFiles([]);
      setShelfStatus(
        `Attached ${count} ${count === 1 ? "file" : "files"} silently to ${target.title}.`,
      );
      if (shelfTimerRef.current) clearTimeout(shelfTimerRef.current);
      shelfTimerRef.current = setTimeout(() => {
        setShelfStatus(null);
        setPanelMode((current) => (current === "drop" ? "collapsed" : current));
      }, 1100);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [shelfFiles, shelfTargetSessionId, snapshot.sessions]);

  const handleQuickLaunchSubmit = useCallback(
    async (payload: {
      prompt: string;
      cwd: string;
      harness: string;
      model?: string;
      draft: boolean;
      reveal: boolean;
    }) => {
      setBusy(true);
      setError(null);
      try {
        await invoke("agent_island_dispatch", {
          action: {
            kind: "quickLaunch",
            prompt: payload.prompt,
            cwd: payload.cwd,
            harness: payload.harness,
            model: payload.model,
            draft: payload.draft,
            attachmentPaths: shelfFiles.map((f) => f.path),
            reveal: payload.reveal,
          } satisfies IslandAction,
        });
        setShelfFiles([]);
        setFocusable(false);
        setPanelMode("collapsed");
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [setFocusable, shelfFiles],
  );

  // Measure rendered content and resize the native frameless window tightly.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const resizeToContent = () => {
      const rect = el.getBoundingClientRect();
      const targetWidth =
        derived.outerState === "hidden"
          ? 160
          : derived.outerState === "micro"
            ? Math.max(180, Math.ceil(rect.width) + 28)
            : derived.outerState === "compact"
              ? Math.max(276, Math.min(468, Math.ceil(rect.width) + 32))
              : Math.max(380, Math.min(560, Math.ceil(rect.width) + 40));
      const targetHeight =
        derived.outerState === "hidden"
          ? 28
          : derived.outerState === "micro" || derived.outerState === "compact"
            ? Math.max(42, Math.min(560, Math.ceil(rect.height) + 16))
            : Math.max(48, Math.min(560, Math.ceil(rect.height) + 28));
      void invoke("agent_island_resize", {
        width: targetWidth,
        height: targetHeight,
      }).catch(() => undefined);
    };

    resizeToContent();
    const observer = new ResizeObserver(resizeToContent);
    observer.observe(el);
    return () => observer.disconnect();
  }, [derived.outerState, overlayItems.length, panelMode, snapshot.sessions.length]);

  const activeCount = useMemo(
    () =>
      snapshot.sessions.filter(
        (s) =>
          s.phase === "running" ||
          s.phase === "waiting_approval" ||
          s.phase === "waiting_question",
      ).length,
    [snapshot.sessions],
  );

  const showDrop = panelMode === "drop";
  const showQuickPrompt = panelMode === "quickPrompt";
  const showBlocking =
    panelMode === "blocking" ||
    (panelMode === "collapsed" && derived.hasBlockingAlert);
  const showSessions = panelMode === "sessions";
  const reducedMotion = prefs.animationTier === "reduced";
  const activeSession =
    snapshot.sessions.find((s) => s.id === snapshot.activeSessionId) ??
    derived.primarySession;

  return (
    <div
      className={`flex h-full w-full items-start justify-center bg-transparent ${
        reducedMotion ? "" : "transition-all duration-200 ease-out"
      }`}
    >
      <div
        ref={containerRef}
        className={`flex justify-center ${
          derived.outerState === "hidden"
            ? "pointer-events-none opacity-0"
            : "pointer-events-auto opacity-100"
        } ${reducedMotion ? "" : "transition-opacity duration-150"}`}
        onMouseEnter={() => {
          setHovered(true);
          setIgnoreCursor(false);
        }}
        onMouseLeave={() => setHovered(false)}
      >
        {showQuickPrompt ? (
          <QuickPromptPanel
            recentProjects={snapshot.recentProjects}
            defaultCwd={activeSession?.cwd}
            defaultHarness={activeSession?.harness}
            attachedFiles={shelfFiles}
            focusOnLaunch={prefs.quickPromptFocusOnLaunch}
            busy={busy}
            error={error}
            focusNonce={quickPromptFocusNonce}
            onFocusOnLaunchChange={(value) =>
              setPrefs((prev) => ({ ...prev, quickPromptFocusOnLaunch: value }))
            }
            onRemoveFile={(path) =>
              setShelfFiles((prev) => prev.filter((f) => f.path !== path))
            }
            onSubmit={handleQuickLaunchSubmit}
            onFocusableChange={setFocusable}
            onCollapse={() => {
              setFocusable(false);
              setError(null);
              setPanelMode("collapsed");
            }}
          />
        ) : showDrop ? (
          <FileDropShelf
            files={shelfFiles}
            sessions={snapshot.sessions}
            targetSessionId={shelfTargetSessionId}
            dragOver={dragOver}
            busy={busy}
            error={error}
            statusMessage={shelfStatus}
            onTargetChange={setShelfTargetSessionId}
            onRemoveFile={(path) =>
              setShelfFiles((prev) => prev.filter((f) => f.path !== path))
            }
            onClear={() => {
              setShelfFiles([]);
              setError(null);
              setShelfStatus(null);
            }}
            onAttach={() => void handleAttachShelf()}
            onAttachAndQuickPrompt={openQuickPrompt}
            onCollapse={() => {
              setDragOver(false);
              setError(null);
              setShelfStatus(null);
              setPanelMode("collapsed");
            }}
          />
        ) : showBlocking && overlayItems.length > 0 ? (
          <BlockingOverlay
            items={overlayItems}
            index={overlayIndex}
            busy={busy}
            error={error}
            onIndexChange={setOverlayIndex}
            onDispatch={handleDispatch}
            onCollapse={() => {
              setFocusable(false);
              setPanelMode("collapsed");
            }}
            onFocusableChange={setFocusable}
            onShowSessions={() => setPanelMode("sessions")}
          />
        ) : showSessions ? (
          <HoverSessionList
            sessions={snapshot.sessions}
            attentionCount={derived.visibleAttention.length}
            onDispatch={handleDispatch}
            onOpenBlocking={() => setPanelMode("blocking")}
            onOpenQuickPrompt={openQuickPrompt}
            onCollapse={() => {
              setFocusable(false);
              setPanelMode("collapsed");
            }}
            onFocusableChange={setFocusable}
          />
        ) : (
          <CollapsedPill
            micro={derived.outerState === "micro"}
            primarySession={derived.primarySession}
            activeCount={activeCount}
            attentionCount={derived.visibleAttention.length}
            hasRunning={derived.hasRunning}
            hasBlocking={derived.hasBlockingAlert}
            hasError={derived.hasError}
            usageSummary={snapshot.usageSummary}
            showQuota={prefs.showQuota}
            reducedMotion={reducedMotion}
            onExpand={() =>
              setPanelMode(
                derived.hasBlockingAlert ? "blocking" : "sessions",
              )
            }
            onOpenQuickPrompt={openQuickPrompt}
          />
        )}
      </div>
    </div>
  );
}
