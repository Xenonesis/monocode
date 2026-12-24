import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  getIslandEnergyMode,
  islandHoverPollMs,
  shouldSilenceAfterWake,
} from "../model/energyPolicy";
import {
  deriveIslandInteraction,
  isBlockingAttention,
  type IslandPanelMode,
} from "../model/islandInteraction";
import {
  ISLAND_PREFS_CHANGE_EVENT,
  loadIslandPreferences,
  type IslandPreferences,
} from "../model/preferences";
import type { IslandAction, IslandSnapshot } from "../model/types";
import { BlockingOverlay } from "./BlockingOverlay";
import { CollapsedPill } from "./CollapsedPill";
import { HoverSessionList } from "./HoverSessionList";

const EMPTY_SNAPSHOT: IslandSnapshot = {
  sessions: [],
  attentionQueue: [],
  recentProjects: [],
  displayLevel: "compact",
  mode: "persistent",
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
  const containerRef = useRef<HTMLDivElement>(null);
  const lastTickRef = useRef(Date.now());
  const wakeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ignoreCursorRef = useRef<boolean | null>(null);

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
      }),
    [
      panelMode,
      prefs.mode,
      prefs.smartSuppress,
      snapshot.attentionQueue,
      snapshot.sessions,
      snapshot.silenced,
      wakeSilenced,
    ],
  );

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
    },
    [],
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
            ? Math.max(168, Math.ceil(rect.width) + 8)
            : derived.outerState === "compact"
              ? Math.max(260, Math.min(432, Math.ceil(rect.width) + 8))
              : Math.max(360, Math.min(520, Math.ceil(rect.width) + 8));
      const targetHeight =
        derived.outerState === "hidden"
          ? 28
          : Math.max(32, Math.min(520, Math.ceil(rect.height) + 6));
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

  const showBlocking =
    panelMode === "blocking" ||
    (panelMode === "collapsed" && derived.hasBlockingAlert);
  const showSessions = panelMode === "sessions";
  const reducedMotion = prefs.animationTier === "reduced";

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
        onMouseEnter={() => setIgnoreCursor(false)}
      >
        {showBlocking && overlayItems.length > 0 ? (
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
            hasBlocking={derived.hasBlockingAlert}
            hasError={derived.hasError}
            usageSummary={snapshot.usageSummary}
            showQuota={prefs.showQuota}
            onExpand={() =>
              setPanelMode(
                derived.hasBlockingAlert ? "blocking" : "sessions",
              )
            }
          />
        )}
      </div>
    </div>
  );
}
