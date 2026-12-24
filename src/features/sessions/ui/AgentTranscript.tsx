import { memo, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { flushSync } from "react-dom";
import { GeneratedImage } from "./GeneratedImage";
import { settleCatchUpFades } from "./wordFade";
import { revealMeasuredTurn, useMeasuredHistory } from "./useMeasuredHistory";
import { layoutTransitionActive, onLayoutTransitionEnd } from "../../../shared/lib/layoutTransition";
import { ToolDetailSession } from "./useToolDetail";
import { HistoryTurn } from "./HistoryTurn";
import { streamMeasurement } from "../model/streamingPerformance";
import { useReplyReflowAnchor } from "./useReplyReflowAnchor";
import { PlanPreview } from "./PlanPreview";
import { OrchestrationPreview } from "../../orchestration/ui/OrchestrationPreview";
import { TaskListPreview } from "./TaskListPreview";
import { ArtifactCard } from "../../artifacts/ui/ArtifactCard";
import { artifactCards } from "../../artifacts/artifacts";
import type { PulseAgentLook } from "../../pulses/model/mono";
import { launchAnchors, pulseAgentSpawnedSessions } from "../../pulses/model/monoSpawnedSessions";
import type { LaunchedSessionView } from "../../pulses/model/monoSpawnedSessions";
import type { PulseAgentSpawnedSession } from "../model/session";
import { LaunchedSessionCard } from "../../pulses/ui/LaunchedSessionCard";
import type { MessageDelivery } from "../../pulses/model/monoMessaging";
import { pulseAgentReactionBlocks } from "../../pulses/model/monoReaction";
import type { ApprovalDecision } from "../../../integrations/harness";
import { isHarnessAuthError, supportsHarnessLogin } from "../../../integrations/harness/core/authSupport";
import { legacyTaskListFromText } from "../model/taskList";
import { resolveModel } from "../model/models";
import { harnessForTurn } from "../model/secondOpinion";
import { TranscriptTurnCache } from "../model/transcriptTurnCache";
import { hasPendingApproval } from "../model/session";
import type { Block, HarnessId, ModelTarget, PlanBuildTarget } from "../model/session";
import { TranscriptPacing, TranscriptVisibility } from "./transcriptVisibility";
import { innerScrollerTakes, useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useTranscriptLayout } from "../hooks/useTranscriptLayout";
import { useTranscriptAnchor } from "../hooks/useTranscriptAnchor";
import { useBottomChatMotion } from "../hooks/useBottomChatMotion";
import { useTranscriptSelection } from "../hooks/useTranscriptSelection";
import type { TranscriptLayout } from "../../settings/model/appearance";
import { AgentMarkdown } from "./AgentMarkdown";
import { TranscriptSelectionMenu } from "./TranscriptSelectionMenu";
import { activityStillRunning, firstFoldableIndex, foldableWork, foldedBlocks, initialThinkingIndex, isThinkingBlock, lastActivityIndex, isProseBlock, needsApproval, nestedScrollAbsorbsWheel, turnCopyText, workKind, workSummaryLine, joinedTurnStart, pulseAgentTurnLatestStart, pulseAgentTurnRuns, opensNewStretch } from "../model/transcriptActivity";
import type { TurnItem } from "../model/transcriptActivity";
import { lastUserTurnBlock } from "../model/editLastTurn";
import { OpenUiHostContext } from "../../openui/openuiContext";
import type { OpenUiActionHandler } from "../../openui/openuiContext";
import { clearTranscriptHighlights, paintTranscriptHighlights, transcriptMutationNeedsRepaint, transcriptWordRanges } from "../model/transcriptHighlights";
import { DaySeparator, InitialThinking, LiveFoldTitle, TurnDuration } from "./transcript/TurnPrimitives";
import { ToolCall, formatWorkingDuration } from "./transcript/ToolCall";
import { SubagentStack } from "./transcript/SubagentStack";
import { HandoffDivider, InterjectionDivider, PulseAgentTurnHeader, PulseAgentWorkApprovals, WorkFoldLine } from "./transcript/Dividers";
import { ActivityPhases } from "./transcript/ActivityTrail";
import { UserMessageBlock } from "./transcript/UserMessageBlock";

export { dayStamp } from "./transcript/TurnPrimitives";
export { PulseAgentActivityTrail } from "./transcript/ActivityTrail";

const NEAR_BOTTOM_PX = 16;

const WHEEL_HOLD_MS = 150;

const INITIAL_TURNS = 20;

/**
 * Turns built before a transcript first paints. Every turn in the initial
 * window costs markdown work on open, so paint the latest few (more if they
 * leave the viewport short) and build the rest of the window after.
 */
const FIRST_PAINT_TURNS = 3;

const TURN_PAGE_SIZE = 20;

/**
 * How long the reader stays back at the end before the history they paged in
 * above unmounts. Each turn retains its DOM, fibers and markdown output.
 */
const HISTORY_TRIM_DELAY_MS = 2000;

export type Props = {
  blocks: Block[];
  /** Archived messages render immediately, even when first loaded in this visit. */
  historicalBlockIds?: ReadonlySet<string>;
  initialTurns?: number;
  pageSize?: number;
  hasEarlier?: boolean;
  loadEarlierOnScroll?: boolean;
  onLoadEarlier?: (beforePrepend: () => void) => Promise<void>;
  onReturnToLatest?: () => void;
  busy?: boolean;
  cwd?: string;
  /** Who the turns are by, in place of the model: a Mono's name. */
  agentName?: string;
  /** A Mono's mascot and color, in place of the provider's mark. */
  agentMascot?: Pick<PulseAgentLook, "mascot" | "color">;
  /** Keeps short conversations at the bottom and skips prompt-to-top anchoring. */
  bottomAligned?: boolean;
  /** Keeps process in the activity trail, with live progress in the header. */
  inlineWork?: boolean;
  messageDeliveries?: ReadonlyMap<string, MessageDelivery>;
  onRetryMessage?: (blockId: string) => void;
  /** Inspect a Mono turn in the activity sidebar. */
  onShowWork?: (turnId: string, blocks: Block[]) => void;
  activeWorkTurnId?: string;
  /** Open one of a Mono turn's launched sessions in the sidebar. */
  onOpenSession?: (turnId: string, blocks: Block[], sessionId: string) => void;
  /** Launched sessions' live status by id, where this window tracks it. */
  launchedSessions?: ReadonlyMap<string, LaunchedSessionView>;
  /** The launched session open in the sidebar. */
  openSessionId?: string;
  /** Marks when each message was sent, for one conversation kept over days. */
  daySeparators?: boolean;
  /** Leaves token and speed details out of each turn's footer. */
  hideTurnMetrics?: boolean;
  harness?: HarnessId;
  model?: string;
  modelSettings?: Record<string, string>;
  pendingQuestion?: boolean;
  /** Work the agent left running when it yielded; the turn waits on it. */
  backgroundTasks?: string[];
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onAddToChat?: (text: string) => void;
  onOpenUiAction?: OpenUiActionHandler;
  onSaveNote?: (text: string) => void | Promise<void>;
  onSendDraft?: (block: Block) => boolean | void;
  onRemoveDraft?: (block: Block) => boolean | void;
  onSaveSelectionNote?: (text: string) => void | Promise<void>;
  onOpenFile?: (path: string) => void;
  onOpenArtifact?: (id: string) => void;
  onOpenDiff?: (path: string) => void;
  onOpenPlan?: (blockId: string) => void;
  onOpenSubagent?: (blockId: string) => void;
  onBuildPlan?: (blockId: string, target?: PlanBuildTarget) => void;
  planBuildTargets?: boolean;
  onSecondOpinion?: (target: ModelTarget, turn: Block[]) => void;
  onHandoff?: (target: ModelTarget, turn: Block[]) => void;
  onEditLastTurn?: () => void;
  editingLastTurn?: boolean;
  onJumpToBottomChange?: (show: boolean) => void;

  onJumpToBottomReady?: (jump: () => void) => void;
  /** Passes a function that renders the turn that holds a block. The render completes before the function returns. */
  onRevealReady?: (reveal: (blockId: string) => boolean) => void;
  onNavigateReady?: (
    navigate: (blockId: string | null, query?: string) => boolean,
  ) => void;
  /** Session-level output shown after the latest reply and before its action row. */
  latestTurnAccessory?: ReactNode;
  /** False while another tab is in front; local transcript state is retained. */
  visible?: boolean;
  /** Kept mounted after its pane closed. Showing it again counts as a new visit. */
  parked?: boolean;
  onScrollerChange?: (el: HTMLDivElement | null) => void;
  /** A worker's transcript: show the orchestrator's turns instead of hiding them. */
  managed?: boolean;
  /** Saved session that omitted tool output is fetched from. */
  sessionId?: string;
};

function AgentTranscriptComponent({
  blocks: sourceBlocks,
  historicalBlockIds,
  initialTurns = INITIAL_TURNS,
  pageSize = TURN_PAGE_SIZE,
  hasEarlier = false,
  loadEarlierOnScroll = false,
  onLoadEarlier,
  onReturnToLatest,
  busy,
  cwd,
  agentName,
  agentMascot,
  bottomAligned = false,
  inlineWork = false,
  messageDeliveries,
  onRetryMessage,
  onShowWork,
  activeWorkTurnId,
  onOpenSession,
  launchedSessions,
  openSessionId,
  daySeparators = false,
  hideTurnMetrics = false,
  harness,
  model,
  modelSettings,
  pendingQuestion = false,
  backgroundTasks,
  onApproval,
  onAddToChat,
  onSaveNote,
  onSendDraft,
  onRemoveDraft,
  onSaveSelectionNote,
  onOpenFile,
  onOpenArtifact,
  onOpenDiff,
  onOpenPlan,
  onOpenSubagent,
  onBuildPlan,
  planBuildTargets = true,
  onSecondOpinion,
  onHandoff,
  onEditLastTurn,
  editingLastTurn = false,
  onJumpToBottomChange,
  onJumpToBottomReady,
  onRevealReady,
  onNavigateReady,
  latestTurnAccessory,

  visible = true,
  parked = false,
  onScrollerChange,
  managed = false,
}: Props) {
  const isPulseAgentChat = !!agentMascot;
  const blocks = useMemo(() => {
    // A Mono's reaction sits on the message it answers, not in a bubble.
    const chatBlocks = isPulseAgentChat
      ? pulseAgentReactionBlocks(sourceBlocks)
      : sourceBlocks;
    if (!harness || !supportsHarnessLogin(harness)) return chatBlocks;
    const visibleBlocks = chatBlocks.filter(
      (block) =>
        !(
          block.role === "system" &&
          block.notice === "error" &&
          isHarnessAuthError(block.text)
        ),
    );
    return visibleBlocks.length === chatBlocks.length
      ? chatBlocks
      : visibleBlocks;
  }, [harness, isPulseAgentChat, sourceBlocks]);
  const editableUserBlockId = useMemo(
    () => lastUserTurnBlock(blocks)?.id,
    [blocks],
  );
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const refreshChatMotion = useRef<(() => void) | null>(null);
  const showJumpRef = useRef(false);
  const distanceFromBottom = useRef(0);
  const lastScrollTop = useRef(0);
  const scrollAdjustments = useRef<number | undefined>(undefined);
  const pointerScrolling = useRef(false);
  const wheelHold = useRef(0);
  const prependHeight = useRef<number | null>(null);
  const prependAnchor = useRef<{ element: HTMLElement; top: number } | null>(
    null,
  );
  const wasVisible = useRef(false);
  const [scrollerEl, setScrollerEl] = useState<HTMLDivElement | null>(null);
  const seenBlocks = useRef<Set<string> | null>(null);
  if (!seenBlocks.current) {
    seenBlocks.current = new Set(
      blocks.filter((block) => block.text).map((block) => block.id),
    );
  }
  useLayoutEffect(() => {
    for (const block of blocks) {
      if (block.text) seenBlocks.current!.add(block.id);
    }
  }, [blocks]);
  const [visibleTurnCount, setVisibleTurnCount] = useState(
    bottomAligned ? initialTurns : Math.min(FIRST_PAINT_TURNS, initialTurns),
  );
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [loadEarlierError, setLoadEarlierError] = useState(false);
  const loadEarlierPending = useRef(false);
  // Turns whose folded work the reader has opened, by turn id.
  const [openWork, setOpenWork] = useState<Record<string, boolean>>({});
  const [searchCurrent, setSearchCurrent] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const highlightOwner = useRef(Symbol("transcript-search"));
  const toggleWork = useCallback((turnId: string, currentlyOpen: boolean) => {
    setOpenWork((open) => ({ ...open, [turnId]: !currentlyOpen }));
  }, []);
  // Keep prompt spacing for this transcript's lifetime, including while it
  // is parked in the pool. A cold historical mount uses its natural height.
  const [anchorTurn, setAnchorTurn] = useState(!!busy);
  // Hidden pooled transcripts are detached, which drops their scroll offset.
  const restoreScroll = useRef(false);
  if (!visible) restoreScroll.current = true;
  const wasParked = useRef(parked);
  if (wasParked.current !== parked) {
    wasParked.current = parked;
    if (parked) {
      restoreScroll.current = true;
      setSearchCurrent(null);
      setSearchQuery("");
    }
  }
  const { selection, dismissSelection } = useTranscriptSelection(
    scrollerEl,
    onAddToChat !== undefined || onSaveSelectionNote !== undefined,
  );
  const transcriptLayout = useTranscriptLayout();
  const promptAnchor = useTranscriptAnchor() && !bottomAligned;
  const lastUserId = lastUserBlockId(blocks, managed);
  const seenUserId = useRef(lastUserId);
  if (lastUserId !== seenUserId.current) {
    seenUserId.current = lastUserId;
    if (lastUserId && !anchorTurn) setAnchorTurn(true);
  }
  const currentModelName = harness
    ? resolveModel(harness, model).name
    : undefined;
  const waitingForApproval = hasPendingApproval(blocks) || pendingQuestion;
  const preparingHandoff = blocks.some(
    (block) =>
      block.role === "handoff" && block.handoff?.status === "preparing",
  );

  const historyTrimTimer = useRef(0);
  const trimHistoryRef = useRef(() => {});
  const setShowJump = useCallback(
    (show: boolean) => {
      if (showJumpRef.current === show) return;
      showJumpRef.current = show;
      onJumpToBottomChange?.(show);
      clearTimeout(historyTrimTimer.current);
      if (!show)
        historyTrimTimer.current = window.setTimeout(
          () => trimHistoryRef.current(),
          HISTORY_TRIM_DELAY_MS,
        );
    },
    [onJumpToBottomChange],
  );
  useEffect(() => () => clearTimeout(historyTrimTimer.current), []);

  const syncPinned = useCallback(
    (el: HTMLElement) => {
      // Rendering can shrink and regrow the transcript before observers run,
      // leaving a browser-clamped offset above the new bottom. An offset alone
      // cannot identify manual scrolling. Input handlers release the pin.
      if (stickToBottom.current && !pointerScrolling.current) {
        lastScrollTop.current = el.scrollTop;
        distanceFromBottom.current = 0;
        setShowJump(false);
        return;
      }
      const wasFollowing = stickToBottom.current;
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      // Content growth changes the distance without moving the reader. A
      // queued event from a previous pin must not unpin (or re-pin) the view.
      // A taller viewport or shorter transcript can also clamp the previous
      // offset to the new bottom; that is a layout adjustment, not a scroll up.
      stickToBottom.current = followsAfterScroll(
        el,
        lastScrollTop.current,
        stickToBottom.current,
      );
      lastScrollTop.current = el.scrollTop;
      distanceFromBottom.current = distance;
      if (stickToBottom.current && !wasFollowing) refreshChatMotion.current?.();
      setShowJump(!stickToBottom.current && el.scrollHeight > el.clientHeight);
    },
    [setShowJump],
  );

  const rememberScroll = useCallback((el: HTMLElement) => {
    scrollAdjustments.current = el.scrollTop;
    lastScrollTop.current = el.scrollTop;
    distanceFromBottom.current =
      el.scrollHeight - el.scrollTop - el.clientHeight;
  }, []);

  const pinTranscript = useCallback(
    (el: HTMLElement | null) => {
      if (!el) return;
      pinToBottom(el);
      rememberScroll(el);
    },
    [rememberScroll],
  );

  const followTranscript = useCallback(
    (el: HTMLElement | null) => {
      if (!el) return;
      // The browser can apply a manual scroll before dispatching its event.
      // Reconcile that offset before a streaming commit or observer pins it.
      syncPinned(el);
      // A gesture whose direction is not known yet may already be scrolling
      // off the main thread. Pinning now would snap it back to the end.
      if (stickToBottom.current && performance.now() >= wheelHold.current)
        pinTranscript(el);
    },
    [pinTranscript, syncPinned],
  );

  const jumpToBottom = useCallback(() => {
    stickToBottom.current = true;
    distanceFromBottom.current = 0;
    setShowJump(false);
    const el = scroller.current;
    syncTranscriptViewport(el);
    pinTranscript(el);
    refreshChatMotion.current?.();
  }, [pinTranscript, setShowJump]);

  const setScroller = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      setScrollerEl(el);
      // The Mono already has overscroll-none. Prefer native scrolling where
      // supported so its first wheel event need not wait on a blocking listener.
      const nativeOverscroll =
        bottomAligned && CSS.supports?.("overscroll-behavior", "none");
      lockOverscroll(nativeOverscroll ? null : el);
    },
    [bottomAligned, lockOverscroll],
  );

  useEffect(() => {
    onJumpToBottomReady?.(jumpToBottom);
  }, [jumpToBottom, onJumpToBottomReady]);

  // A pooled transcript outlives its pane; tell each new owner where it stands.
  useEffect(() => {
    onJumpToBottomChange?.(showJumpRef.current);
  }, [onJumpToBottomChange]);

  useLayoutEffect(() => {
    onScrollerChange?.(scrollerEl);
    return () => onScrollerChange?.(null);
  }, [onScrollerChange, scrollerEl]);

  useEffect(() => {
    if (!visible || !scrollerEl) return;
    const onScroll = () => {
      if (scrollerEl.isConnected && scrollerEl.clientHeight > 0)
        syncPinned(scrollerEl);
    };
    let release: ReturnType<typeof setTimeout> | undefined;
    let heldScrollTop: number | undefined;
    const pauseFollowing = () => {
      stickToBottom.current = false;
      setShowJump(scrollerEl.scrollHeight > scrollerEl.clientHeight);
    };
    const holdFollowing = () => {
      heldScrollTop ??= scrollerEl.scrollTop;
      wheelHold.current = performance.now() + WHEEL_HOLD_MS;
      clearTimeout(release);
      release = setTimeout(() => {
        if (!scrollerEl.isConnected) return;
        if (
          heldScrollTop !== undefined &&
          scrollerEl.scrollTop < heldScrollTop &&
          !scrollClampedToBottom(scrollerEl, heldScrollTop)
        )
          pauseFollowing();
        heldScrollTop = undefined;
        followTranscript(scrollerEl);
      }, WHEEL_HOLD_MS);
    };
    const onWheel = (e: WheelEvent) => {
      if (innerScrollerTakes(scrollerEl, e)) return;
      if (e.deltaY < 0) {
        pauseFollowing();
      } else if (e.deltaY === 0) {
        // A trackpad gesture can open with an event that carries no
        // direction, and the rest of it may reach us after the scroll has
        // moved. Hold the pin until its upward events can release it.
        holdFollowing();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch") pointerScrolling.current = true;
      if (event.target === scrollerEl) pauseFollowing();
    };
    const onPointerUp = () => {
      if (pointerScrolling.current && scrollerEl.isConnected)
        syncPinned(scrollerEl);
      pointerScrolling.current = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest("input, textarea, select"))
      )
        return;
      if (
        event.key !== "ArrowUp" &&
        event.key !== "PageUp" &&
        event.key !== "Home" &&
        !(event.key === " " && event.shiftKey)
      )
        return;
      if (!innerScrollerTakes(scrollerEl, { target, deltaX: 0, deltaY: -1 }))
        pauseFollowing();
    };
    let touchY: number | undefined;
    const onTouchStart = (event: TouchEvent) => {
      touchY = event.touches[0]?.clientY;
      holdFollowing();
    };
    const onTouchMove = (event: TouchEvent) => {
      const next = event.touches[0]?.clientY;
      if (touchY !== undefined && next !== undefined && next > touchY) {
        if (
          !innerScrollerTakes(scrollerEl, {
            target: event.target,
            deltaX: 0,
            deltaY: touchY - next,
          })
        )
          pauseFollowing();
      }
      touchY = next;
    };
    scrollerEl.addEventListener("scroll", onScroll, { passive: true });
    scrollerEl.addEventListener("wheel", onWheel, { passive: true });
    scrollerEl.addEventListener("pointerdown", onPointerDown, {
      passive: true,
    });
    document.addEventListener("pointerup", onPointerUp, { passive: true });
    document.addEventListener("pointercancel", onPointerUp, { passive: true });
    scrollerEl.addEventListener("keydown", onKeyDown);
    scrollerEl.addEventListener("touchstart", onTouchStart, { passive: true });
    scrollerEl.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      clearTimeout(release);
      scrollerEl.removeEventListener("scroll", onScroll);
      scrollerEl.removeEventListener("wheel", onWheel);
      scrollerEl.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerUp);
      pointerScrolling.current = false;
      scrollerEl.removeEventListener("keydown", onKeyDown);
      scrollerEl.removeEventListener("touchstart", onTouchStart);
      scrollerEl.removeEventListener("touchmove", onTouchMove);
    };
  }, [scrollerEl, followTranscript, setShowJump, syncPinned, visible]);

  useLayoutEffect(() => {
    stickToBottom.current = true;
    setShowJump(false);
    const el = scroller.current;
    syncTranscriptViewport(el);
    pinTranscript(el);
  }, [lastUserId, pinTranscript, setShowJump]);

  // In the chat layout a sent prompt rises from the upper screen into its
  // anchored spot at the top. On mount this only plays for a session's first
  // send, and only just after it: a transcript remounted mid-reply (its tab
  // was evicted from the pool) must not replay it and hide the turn again.
  // Nor does a prompt sent while the tab was hidden: a hidden transcript does
  // not render, so it only reaches here as the tab comes back.
  const introducePrompt = useRef({ chat: false, anchor: false, visible });
  introducePrompt.current = {
    chat: transcriptLayout === "chat",
    anchor: promptAnchor && anchorTurn,
    visible,
  };
  // The prompt this has already handled, so the effect running again for the
  // same one (StrictMode replays effects of a component it places) neither
  // replays the motion nor cuts it short. Undefined until the first run.
  const introducedPrompt = useRef<{ id?: string; cancel?: () => void }>(
    undefined,
  );
  useLayoutEffect(() => {
    const previous = introducedPrompt.current;
    if (previous && previous.id === lastUserId) return;
    const mounting = !previous;
    previous?.cancel?.();
    introducedPrompt.current = { id: lastUserId };
    const { chat, anchor, visible } = introducePrompt.current;
    if (!lastUserId || !chat || !anchor || !visible) return;
    // Runs before the effect below records this render's visibility.
    if (!mounting && !wasVisible.current) return;
    if (
      mounting &&
      !(
        busy &&
        userTurnCount(blocks, managed) === 1 &&
        justSent(blocks.find((block) => block.id === lastUserId))
      )
    )
      return;
    introducedPrompt.current.cancel = riseIntoAnchor(
      scroller.current,
      lastUserId,
    );
    // Only a new prompt starts the motion; later renders must not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastUserId]);

  useLayoutEffect(() => {
    const opened = visible && !wasVisible.current;
    wasVisible.current = visible;
    if (!opened) return;
    const el = scroller.current;
    if (!el) return;
    const stopSettling = settleCatchUpFades(el);
    syncTranscriptViewport(el);
    const restore = restoreScroll.current;
    restoreScroll.current = false;
    // Previously opened tabs normally retain their scroll position. Only pin
    // when the scroller looks empty after being hidden with `display: none`.
    if (el.scrollHeight <= el.clientHeight + NEAR_BOTTOM_PX) {
      stickToBottom.current = true;
      setShowJump(false);
      pinTranscript(el);
    } else if (restore && stickToBottom.current) {
      // Reattaching reset the offset to the top. Pin before any follow reads
      // that reset as the reader scrolling up and lets go of the end.
      pinTranscript(el);
    } else if (restore) {
      el.scrollTop = Math.max(
        0,
        el.scrollHeight - el.clientHeight - distanceFromBottom.current,
      );
      rememberScroll(el);
    }
    return stopSettling;
  }, [visible, pinTranscript, rememberScroll, setShowJump]);

  useLayoutEffect(() => {
    const el = scrollerEl;
    const inner = el?.firstElementChild;
    if (!visible || !el || !inner) return;
    const onResize = () => {
      // A parked transcript's scroller is detached and measures zero.
      if (!el.isConnected) return;
      syncTranscriptViewport(el);
      followTranscript(el);
      if (bottomAligned && !stickToBottom.current)
        setShowJump(!isNearBottom(el, 1));
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(inner);
    observer.observe(el);
    const stopTransitionEnd = onLayoutTransitionEnd(onResize);
    onResize();
    return () => {
      observer.disconnect();
      stopTransitionEnd();
    };
  }, [bottomAligned, scrollerEl, followTranscript, setShowJump, visible]);

  useTurnScrollAnchor(scrollerEl, visible, stickToBottom, rememberScroll);
  useReplyReflowAnchor(
    scrollerEl,
    visible,
    stickToBottom,
    rememberScroll,
    scrollAdjustments,
  );

  const [turnCache] = useState(() => new TranscriptTurnCache());
  const undeliveredMessageIds = useMemo(
    () => new Set(messageDeliveries?.keys()),
    [messageDeliveries],
  );
  const turns = turnCache.group(blocks, managed, inlineWork);
  // A scheduled update can land while the chat's own turn is still running.
  const activeTurnIndex = turns.reduce(
    (latest, turn, index) =>
      turn[0].monoHabit || turn[0].role === "handoff" ? latest : index,
    -1,
  );
  const firstVisibleTurn = Math.max(0, turns.length - visibleTurnCount);
  const hasOpened = useRef(visible);
  hasOpened.current ||= visible;
  const visibleTurns = hasOpened.current ? turns.slice(firstVisibleTurn) : [];
  useMeasuredHistory(scrollerEl, visible, turns, !!searchQuery);
  const turnsRef = useRef(turns);
  turnsRef.current = turns;
  const visibleTurnCountRef = useRef(visibleTurnCount);
  visibleTurnCountRef.current = visibleTurnCount;
  const searchingRef = useRef(false);
  searchingRef.current = !!searchQuery;

  // Turns paged in while reading earlier stay mounted only while the reader
  // is up there. Once following the end again, or hidden while following it,
  // the window returns to its opening size. Removing turns above a pinned
  // viewport leaves what the reader sees in place.
  trimHistoryRef.current = () => {
    const el = scroller.current;
    if (
      !stickToBottom.current ||
      searchingRef.current ||
      visibleTurnCountRef.current <= initialTurns
    )
      return;
    const selection = window.getSelection();
    if (
      el &&
      selection &&
      !selection.isCollapsed &&
      (el.contains(selection.anchorNode) || el.contains(selection.focusNode))
    )
      return;
    setVisibleTurnCount(initialTurns);
  };
  useEffect(() => {
    if (!visible) trimHistoryRef.current();
  }, [visible]);

  useLayoutEffect(() => {
    const previousHeight = prependHeight.current;
    const el = scroller.current;
    if (!el) return;
    if (previousHeight == null) {
      // The opening window grows above the screen. Settle the offset in this
      // commit: a scroll event queued by an earlier pin would otherwise read
      // the taller transcript first and unpin it partway up. The insert can
      // also nudge the offset itself, so do not read that as the reader
      // scrolling; a wheel or touch has already released the pin.
      if (stickToBottom.current) {
        syncTranscriptViewport(el);
        pinTranscript(el);
      } else {
        el.scrollTop =
          el.scrollHeight - el.clientHeight - distanceFromBottom.current;
        rememberScroll(el);
      }
      return;
    }
    prependHeight.current = null;
    const anchor = prependAnchor.current;
    prependAnchor.current = null;
    const shift = anchor?.element.isConnected
      ? anchor.element.getBoundingClientRect().top -
        el.getBoundingClientRect().top +
        el.scrollTop -
        anchor.top
      : el.scrollHeight - previousHeight;
    el.scrollTop += shift;
    rememberScroll(el);
  }, [visibleTurnCount, pinTranscript, rememberScroll]);

  // Short turns can leave the first paint with empty space above them, and
  // the rest of the window arriving later would then push everything down.
  // Top up before painting until the viewport is covered.
  useLayoutEffect(() => {
    if (visibleTurnCount >= Math.min(initialTurns, turns.length)) return;
    const el = scroller.current;
    if (!el || el.clientHeight === 0) return;
    if (el.scrollHeight > el.clientHeight) return;
    setVisibleTurnCount((count) =>
      Math.min(initialTurns, count + FIRST_PAINT_TURNS),
    );
  }, [visibleTurnCount, turns.length, initialTurns]);

  useEffect(() => {
    if (bottomAligned || !visible || visibleTurnCount >= initialTurns) return;
    // Paint the opening window first, then warm one historical turn at a time.
    // Expanding all twenty at once forced a large synchronous WebKit layout.
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        if (stickToBottom.current)
          startTransition(() =>
            setVisibleTurnCount((count) => Math.min(initialTurns, count + 1)),
          );
      }, 16);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [bottomAligned, initialTurns, visible, visibleTurnCount]);

  const prepareToPrepend = useCallback(() => {
    const el = scroller.current;
    if (el) {
      prependHeight.current = el.scrollHeight;
      prependAnchor.current = null;
      if (bottomAligned) {
        const viewportTop = el.getBoundingClientRect().top;
        for (const turn of el.querySelectorAll<HTMLElement>(
          ".transcript-turn",
        )) {
          const rect = turn.getBoundingClientRect();
          if (rect.bottom <= viewportTop) continue;
          // Content coordinates keep subsequent native scrolling independent
          // of the height added above this exact message.
          prependAnchor.current = {
            element: turn,
            top: rect.top - viewportTop + el.scrollTop,
          };
          break;
        }
      }
    }
    stickToBottom.current = false;
  }, [bottomAligned]);

  const loadEarlier = useCallback(async () => {
    if (loadEarlierPending.current) return;
    if (firstVisibleTurn === 0 && (!onLoadEarlier || !hasEarlier)) return;
    setLoadEarlierError(false);
    if (firstVisibleTurn > 0) {
      prepareToPrepend();
      setVisibleTurnCount((count) => Math.min(turns.length, count + pageSize));
      return;
    }
    if (!onLoadEarlier || !hasEarlier) return;
    loadEarlierPending.current = true;
    setLoadingEarlier(true);
    try {
      // Snapshot at the arrival of the page, after any scrolling or streamed
      // output during the request, and before the older DOM is inserted.
      let prepared = false;
      await onLoadEarlier(() => {
        prepareToPrepend();
        prepared = true;
      });
      if (prepared) setVisibleTurnCount((count) => count + pageSize);
    } catch {
      prependHeight.current = null;
      prependAnchor.current = null;
      setLoadEarlierError(true);
    } finally {
      loadEarlierPending.current = false;
      setLoadingEarlier(false);
    }
  }, [
    firstVisibleTurn,
    hasEarlier,
    onLoadEarlier,
    pageSize,
    prepareToPrepend,
    turns.length,
  ]);

  useEffect(() => {
    if (!loadEarlierOnScroll || !visible || !scrollerEl) return;
    let previousTop = scrollerEl.scrollTop;
    const onScroll = () => {
      const top = scrollerEl.scrollTop;
      const scrollingUp = top < previousTop;
      previousTop = top;
      if (scrollingUp && top <= 160 && !stickToBottom.current)
        void loadEarlier();
    };
    // A short page may fit the viewport, so scrolling upward can reach the
    // boundary without changing scrollTop or firing a scroll event.
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY < 0 && scrollerEl.scrollTop <= 160) void loadEarlier();
    };
    scrollerEl.addEventListener("scroll", onScroll, { passive: true });
    scrollerEl.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      scrollerEl.removeEventListener("scroll", onScroll);
      scrollerEl.removeEventListener("wheel", onWheel);
    };
  }, [loadEarlier, loadEarlierOnScroll, scrollerEl, visible]);

  const revealBlock = useCallback(
    (blockId: string): boolean => {
      const all = turnsRef.current;
      const index = all.findIndex((turn) =>
        turn.some((block) => block.id === blockId),
      );
      if (index < 0) return false;
      const needed = all.length - index;
      if (needed > visibleTurnCountRef.current) {
        prepareToPrepend();
        // Synchronous. The caller finds the turn in the DOM after this call.
        flushSync(() => setVisibleTurnCount(needed));
      }
      const row = scroller.current?.querySelector<HTMLElement>(
        `[data-transcript-turn="${CSS.escape(all[index][0].id)}"]`,
      );
      if (row) revealMeasuredTurn(row);
      return true;
    },
    [prepareToPrepend],
  );

  useEffect(() => {
    onRevealReady?.(revealBlock);
  }, [revealBlock, onRevealReady]);

  const navigateToBlock = useCallback(
    (blockId: string | null, query = ""): boolean => {
      if (!blockId) {
        setSearchCurrent(null);
        setSearchQuery("");
        return true;
      }
      const turn = turnsRef.current.find((item) =>
        item.some((block) => block.id === blockId),
      );
      if (!turn || !revealBlock(blockId)) return false;
      const turnId = turn[0].id;
      // A result inside folded work needs its row rendered before measuring it.
      flushSync(() => {
        setOpenWork((current) =>
          current[turnId] ? current : { ...current, [turnId]: true },
        );
        setSearchCurrent(blockId);
        setSearchQuery(query);
      });
      const el = scroller.current;
      if (!el) return false;
      el.dispatchEvent(new WheelEvent("wheel", { deltaY: -1 }));
      const align = () => {
        const target =
          el.querySelector<HTMLElement>(
            '[data-transcript-search-current="true"]',
          ) ??
          el.querySelector<HTMLElement>(
            `[data-transcript-turn="${CSS.escape(turnId)}"]`,
          );
        if (!target) return;
        revealMeasuredTurn(target);
        const wordRect = query
          ? transcriptWordRanges(el, query).current?.getBoundingClientRect?.()
          : null;
        const targetTop =
          wordRect && wordRect.height > 0
            ? wordRect.top
            : target.getBoundingClientRect().top;
        const delta = targetTop - el.getBoundingClientRect().top - 42;
        if (Math.abs(delta) > 2) {
          el.scrollTop += delta;
          rememberScroll(el);
        }
      };
      align();
      requestAnimationFrame(align);
      return true;
    },
    [revealBlock, rememberScroll],
  );

  useEffect(() => {
    onNavigateReady?.(navigateToBlock);
  }, [navigateToBlock, onNavigateReady]);

  useEffect(() => {
    const el = scroller.current;
    const owner = highlightOwner.current;
    if (!el || !visible || !searchQuery) {
      clearTranscriptHighlights(owner);
      return;
    }
    let frame = 0;
    let pending: MutationRecord[] = [];
    const paint = () => {
      const { matches, current } = transcriptWordRanges(el, searchQuery);
      paintTranscriptHighlights(owner, matches, current);
    };
    const observer = new MutationObserver((records) => {
      for (const record of records) pending.push(record);
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const changed = pending;
        pending = [];
        if (transcriptMutationNeedsRepaint(changed, searchQuery)) paint();
      });
    });
    observer.observe(el, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    paint();
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      clearTranscriptHighlights(owner);
    };
  }, [visible, searchQuery, searchCurrent, visibleTurnCount, openWork]);

  refreshChatMotion.current = useBottomChatMotion(
    scrollerEl,
    visible,
    stickToBottom,
    blocks,
    bottomAligned && !!busy && userTurnCount(blocks, managed) === 1,
    !!busy,
    historicalBlockIds,
    bottomAligned,
    wheelHold,
    bottomAligned,
    rememberScroll,
  );

  return (
    <div
      ref={setScroller}
      className={`agent-transcript h-full overflow-y-auto overscroll-none [overflow-anchor:none] font-mono text-[13px] leading-5${bottomAligned ? " pulse-transcript-fades scrollbar-none" : ""}`}
    >
      <TranscriptContent bottomAligned={bottomAligned}>
        {onReturnToLatest ? (
          <div className="flex justify-center px-4 py-2">
            <button
              type="button"
              className="text-content/60 hover:text-content"
              onClick={() => {
                stickToBottom.current = true;
                prependHeight.current = null;
                setVisibleTurnCount(initialTurns);
                setSearchCurrent(null);
                setSearchQuery("");
                onReturnToLatest();
              }}
            >
              Back to latest messages
            </button>
          </div>
        ) : null}
        {loadEarlierOnScroll && (loadingEarlier || loadEarlierError) ? (
          <div
            role="status"
            className="pointer-events-none sticky top-0 z-10 h-0 text-center font-sans text-[12px] text-content/60"
          >
            <span className="inline-block rounded-md bg-background-base px-2.5 py-1.5">
              {loadingEarlier
                ? "Loading earlier messages…"
                : "Couldn't load earlier messages. Scroll up to retry."}
            </span>
          </div>
        ) : null}
        {!loadEarlierOnScroll && (firstVisibleTurn > 0 || hasEarlier) ? (
          <div className="flex justify-center px-4 py-3">
            <button
              type="button"
              className="rounded-md bg-content/8 px-2.5 py-1.5 font-sans text-[12px] text-content/60 hover:bg-content/12 hover:text-content"
              onClick={() => void loadEarlier()}
              disabled={loadingEarlier}
            >
              {loadingEarlier
                ? "Loading earlier messages…"
                : loadEarlierError
                  ? "Couldn't load messages. Try again"
                  : "Load earlier messages"}
            </button>
          </div>
        ) : null}
        {visibleTurns.map((turn, turnIndex) => {
          const isLastTurn = firstVisibleTurn + turnIndex === turns.length - 1;
          // A Mono's own follow-up replies join the turn they follow; each
          // run keeps its prompt, but the turn reads as one message.
          const runs = inlineWork ? pulseAgentTurnRuns(turn) : [turn];
          const userBlock = inlineWork
            ? pulseAgentTurnUserBlock(runs[0], messageDeliveries)
            : turnUserBlock(turn, managed);
          const lastRun =
            runs.length > 1
              ? pulseAgentTurnUserBlock(runs[runs.length - 1], messageDeliveries)
              : userBlock;
          const habit = turn[0].monoHabit;
          // Older saved reports may have lost their habit tag. A Mono's
          // standalone reply still needs its identity and response actions.
          const standaloneReply =
            !userBlock && !!(agentName || habit) && turn.some(isProseBlock);
          const durationMs =
            runs.length > 1
              ? sumDurations(
                  runs.map(
                    (run) =>
                      pulseAgentTurnUserBlock(run, messageDeliveries)?.durationMs,
                  ),
                )
              : userBlock?.durationMs;
          const settled = !(
            busy &&
            !standaloneReply &&
            firstVisibleTurn + turnIndex === activeTurnIndex
          );
          const proposals = turn.filter((block) => block.orchestration);
          const artifacts = artifactCards(turn);
          // Proposals are turn results, like the changes card. Keep them out
          // of the live work and append them after all of the lead's output.
          const items = turnCache.turnItems(turn, settled, {
            managed,
            inlineWork,
            undeliveredMessageIds,
          });
          // Earlier activity groups have already been followed by prose or
          // more work. Only the last one can still be the live group.
          const foldedAt = lastActivityIndex(items);
          const initialThinkingAt = initialThinkingIndex(items);
          const startedAt =
            userBlock?.startedAt ??
            habit?.at ??
            turn[0].startedAt ??
            joinedTurnStart(turns, firstVisibleTurn + turnIndex);
          const previousTurn = turns[firstVisibleTurn + turnIndex - 1];
          const previousAt = !previousTurn
            ? undefined
            : inlineWork
              ? pulseAgentTurnLatestStart(previousTurn)
              : (turnUserBlock(previousTurn, managed)?.startedAt ??
                previousTurn[0].monoHabit?.at ??
                previousTurn[0].startedAt);
          const stampAt =
            daySeparators &&
            startedAt != null &&
            opensNewStretch(startedAt, previousAt)
              ? startedAt
              : undefined;
          // The agent starting its answer is the end of the work: fold the
          // groups then, not when the turn finally settles, so the collapse
          // never lands under the text you have already started reading.
          const answering =
            foldedAt >= 0 &&
            items
              .slice(foldedAt + 1)
              .some(
                (item) => item.type === "block" && isProseBlock(item.block),
              );
          const workStillRunning = activityStillRunning(turn);
          // New turns carry immutable model provenance. Legacy turns do not,
          // so omit their model instead of rewriting history from the picker.
          const turnModel = userBlock?.turnModel;
          const turnHarness = harness
            ? (turnModel?.harness ?? harnessForTurn(blocks, turn, harness))
            : undefined;
          // Work the turn has already answered for folds away behind one line,
          // leaving the prompt and the answer to it.
          const turnId = turn[0].id;
          const spawnedSessions = inlineWork ? pulseAgentSpawnedSessions(turn) : [];
          const launchCards = launchAnchors(items, spawnedSessions);
          const renderLaunches = (
            launches: readonly PulseAgentSpawnedSession[],
            key: string,
            spacing: string,
          ) => (
            <div
              key={key}
              data-launched-sessions
              className={`flex flex-col gap-2 px-4 pt-1 ${spacing}`}
            >
              {launches.map((launch) => (
                <LaunchedSessionCard
                  key={launch.sessionId}
                  launch={launch}
                  view={launchedSessions?.get(launch.sessionId)}
                  open={openSessionId === launch.sessionId}
                  onOpen={
                    onOpenSession
                      ? () => onOpenSession(turnId, turn, launch.sessionId)
                      : undefined
                  }
                />
              ))}
            </div>
          );
          const fold = inlineWork ? undefined : foldableWork(items);
          const folded = fold ? foldedBlocks(items, fold) : [];
          const summarizedWork = inlineWork
            ? items.flatMap((item) =>
                item.type === "block" ? [] : item.blocks,
              )
            : folded;
          const workOpen = openWork[turnId] ?? false;
          // The fold line is the turn's status line from the first token to
          // the last: the mark, and the clock beside it. It never moves, so a
          // turn settling does not shuffle the layout around the answer.
          const live = visible && !settled && !preparingHandoff;
          // A Mono's turns are its own, whichever model ran them.
          const turnModelName =
            agentName ??
            turnModel?.name ??
            (live ? currentModelName : undefined);
          // The fold line speaks for the main agent only. A delegated run has
          // its own row, which says who is working and how it went, so saying
          // it again here would be two lines telling the same story.
          const foldTitle: ReactNode =
            habit || standaloneReply ? (
              (agentName ?? habit?.name)
            ) : live ? (
              <LiveFoldTitle
                startedAt={startedAt}
                paused={waitingForApproval}
                waitingLabel={
                  managed && waitingForApproval
                    ? "Waiting for orchestrator"
                    : pendingQuestion
                      ? "Waiting for answers"
                      : undefined
                }
                background={backgroundTasks}
                modelName={turnModelName}
              />
            ) : agentMascot && agentName ? (
              // A Mono signs its settled turns with just its mascot and name.
              <span className="font-medium text-content/80">{agentName}</span>
            ) : durationMs != null ? (
              formatWorkingDuration(durationMs, turnModelName, true)
            ) : inlineWork && turnModelName ? (
              turnModelName
            ) : (
              workSummaryLine(summarizedWork)
            );
          // A Mono that only reacted answered on the message itself.
          const reactedOnly =
            inlineWork &&
            !live &&
            items.every(
              (item) => item.type === "block" && item.block.role === "user",
            ) &&
            items.some(
              (item) => item.type === "block" && !!item.block.monoReaction,
            );
          const showFoldLine =
            !reactedOnly &&
            (!!habit ||
              standaloneReply ||
              live ||
              durationMs != null ||
              (inlineWork
                ? items.some(
                    (item) =>
                      item.type !== "block" || item.block.role !== "user",
                  )
                : !!fold));
          // It sits where the work starts, from before there is any: the row
          // is there from the first token, so nothing shoves the answer down
          // when the turn folds.
          const firstWork =
            habit || standaloneReply
              ? 0
              : inlineWork
                ? items.findIndex(
                    (item) =>
                      item.type !== "block" || item.block.role !== "user",
                  )
                : firstFoldableIndex(items);
          const foldLineAt = fold
            ? fold.start
            : firstWork >= 0
              ? firstWork
              : items.length;
          const isCurrentItem = (item: TurnItem) =>
            item.type === "block"
              ? item.block.id === searchCurrent
              : item.blocks.some((block) => block.id === searchCurrent);
          // A reaction hides the reply between two messages, so the next
          // turn's message stacks onto this one as if nothing came between.
          const stacksIntoNextTurn =
            reactedOnly &&
            stacksAfterReaction(
              turn,
              turns[firstVisibleTurn + turnIndex + 1],
              daySeparators,
            );
          const stackedOnPreviousTurn =
            inlineWork &&
            !!previousTurn &&
            previousTurn.every((block) => block.role === "user") &&
            stacksAfterReaction(previousTurn, turn, daySeparators);
          const isCompactFollowUp = (item: TurnItem, index: number) => {
            const next = items[index + 1];
            return (
              inlineWork &&
              item.type === "block" &&
              item.block.role === "user" &&
              (next
                ? next.type === "block" && next.block.role === "user"
                : stacksIntoNextTurn)
            );
          };
          const renderItem = (item: TurnItem, itemIndex: number) =>
            item.type === "subagents" && !inlineWork ? (
              <SubagentStack
                key={item.blocks[0].id}
                blocks={item.blocks}
                cwd={cwd}
                live={live}
                onOpenFile={onOpenFile}
                onOpenDiff={onOpenDiff}
                onOpenSubagent={onOpenSubagent}
              />
            ) : item.type !== "block" ? (
              inlineWork ? (
                <PulseAgentWorkApprovals
                  key={item.blocks[0].id}
                  blocks={item.blocks}
                  cwd={cwd}
                  onApproval={onApproval}
                  onOpenFile={onOpenFile}
                  onOpenDiff={onOpenDiff}
                />
              ) : itemIndex === initialThinkingAt ? (
                <InitialThinking
                  key={item.blocks[0].id}
                  live={visible && !settled}
                  blocks={item.blocks}
                  cwd={cwd}
                  backgroundTasks={backgroundTasks}
                  onOpenFile={onOpenFile}
                />
              ) : (
                <ActivityPhases
                  key={item.blocks[0].id}
                  blocks={item.blocks}
                  cwd={cwd}
                  done={
                    settled ||
                    itemIndex < foldedAt ||
                    (answering && !workStillRunning)
                  }
                  onApproval={onApproval}
                  onOpenFile={onOpenFile}
                  onOpenDiff={onOpenDiff}
                  onOpenSubagent={onOpenSubagent}
                />
              )
            ) : (
              <TranscriptBlock
                key={item.block.id}
                block={item.block}
                revealOnMount={
                  visible &&
                  wasVisible.current &&
                  !historicalBlockIds?.has(item.block.id) &&
                  !seenBlocks.current!.has(item.block.id)
                }
                layout={transcriptLayout}
                bubbleTail={!!agentMascot}
                localMedia={isPulseAgentChat}
                compactFollowUp={isCompactFollowUp(item, itemIndex)}
                stackedOnPrevious={
                  itemIndex === 0
                    ? stackedOnPreviousTurn
                    : isCompactFollowUp(items[itemIndex - 1], itemIndex - 1)
                }
                delivery={messageDeliveries?.get(item.block.id)}
                onRetryMessage={onRetryMessage}
                visible={item.block.role === "user" ? visible : undefined}
                stickyIndex={firstVisibleTurn + turnIndex + 1}
                // Prose reads the same wherever it lands: under the fold
                // line at the top of the turn, or under the work it follows.
                underLine={
                  isProseBlock(item.block) &&
                  (items[itemIndex - 1]?.type === "activity" ||
                    items[itemIndex - 1]?.type === "subagents" ||
                    (itemIndex === foldLineAt && showFoldLine))
                }
                onApproval={onApproval}
                onSaveNote={onSaveNote}
                onSendDraft={onSendDraft}
                onRemoveDraft={onRemoveDraft}
                onOpenFile={onOpenFile}
                onOpenDiff={onOpenDiff}
                onOpenPlan={onOpenPlan}
                onBuildPlan={onBuildPlan}
                planBusy={!!busy}
                planHarness={planBuildTargets ? harness : undefined}
                planModel={model}
                planModelSettings={modelSettings}
                cwd={cwd}
                onEditLastTurn={
                  onEditLastTurn &&
                  settled &&
                  item.block.role === "user" &&
                  item.block.id === editableUserBlockId &&
                  !item.block.draft
                    ? onEditLastTurn
                    : undefined
                }
                editing={
                  editingLastTurn &&
                  item.block.role === "user" &&
                  item.block.id === editableUserBlockId
                }
              />
            );
          // The fold reaches across a stack of delegated runs, but those rows
          // do not collapse with it: they are lifted out and parked under the
          // work, where they stay put however often it re-folds.
          const foldEntries = fold
            ? items.slice(fold.start, fold.end + 1).map((entry, offset) => ({
                entry,
                index: fold.start + offset,
              }))
            : [];
          const foldSubagents = foldEntries.filter(
            ({ entry }) => entry.type === "subagents",
          );
          const foldWork = foldEntries.filter(
            ({ entry }) => entry.type !== "subagents",
          );
          const foldLineRow = (
            <TurnRow key="work-fold" folded={!showFoldLine}>
              {inlineWork ? (
                <PulseAgentTurnHeader
                  blocks={turn}
                  title={foldTitle}
                  name={turnModelName}
                  harness={turnHarness}
                  agentMascot={agentMascot}
                  active={!settled}
                  live={live}
                  waitingForAnswers={!!pendingQuestion}
                  backgroundTasks={backgroundTasks}
                  onShowWork={
                    onShowWork ? () => onShowWork(turnId, turn) : undefined
                  }
                  workExpanded={activeWorkTurnId === turnId}
                  searchCurrent={
                    turn.some((block) => block.id === searchCurrent) &&
                    !items.some((item) =>
                      item.type === "block"
                        ? item.block.id === searchCurrent
                        : item.blocks.some(
                            (block) =>
                              block.id === searchCurrent &&
                              needsApproval(block),
                          ),
                    )
                  }
                />
              ) : (
                <WorkFoldLine
                  title={foldTitle}
                  kind={workKind(summarizedWork)}
                  harness={turnHarness}
                  agentMascot={agentMascot}
                  live={live}
                  expandable={!!fold}
                  open={workOpen && !!fold}
                  onToggle={() => toggleWork(turnId, workOpen)}
                />
              )}
            </TurnRow>
          );
          return (
            <HistoryTurn
              key={turn[0].id}
              id={turnId}
              // A stacked message sits as close as one in the same turn, so
              // the gap between turns gives way.
              className={`transcript-turn flex min-w-0 flex-col${inlineWork && !reactedOnly ? " transcript-turn-mono" : ""}${stacksIntoNextTurn ? " -mb-1" : ""}${
                isLastTurn ? " transcript-turn-live" : ""
              }${
                promptAnchor && anchorTurn && isLastTurn && userBlock
                  ? " transcript-turn-anchor"
                  : ""
              }`}
            >
              {stampAt != null ? <DaySeparator at={stampAt} /> : null}
              {items
                .flatMap((item, itemIndex) => {
                  // The header carries the process; only approvals need a row
                  // in the chat. The full turn remains in the activity sidebar.
                  if (
                    inlineWork &&
                    item.type !== "block" &&
                    !item.blocks.some(needsApproval)
                  )
                    return itemIndex === foldLineAt ? [foldLineRow] : [];
                  const inFold =
                    !!fold && itemIndex >= fold.start && itemIndex <= fold.end;
                  if (inFold) {
                    if (itemIndex !== fold.start) return [];
                    return [
                      foldLineRow,
                      <TurnRow key="work-details" folded={!workOpen}>
                        {() =>
                          foldWork.map(({ entry, index }, offset) => (
                            <div
                              key={turnItemKey(entry)}
                              data-transcript-search-item
                              data-transcript-search-current={
                                isCurrentItem(entry) || undefined
                              }
                              className={`flow-root pb-1 last:pb-0 pl-5 zen-fold-rail ${
                                offset === foldWork.length - 1
                                  ? "zen-fold-tail"
                                  : ""
                              }${
                                // Prose the trail holds is the agent talking
                                // while it works; the marker lets it read as
                                // process, not result.
                                entry.type === "block" &&
                                isProseBlock(entry.block)
                                  ? " zen-fold-prose"
                                  : ""
                              }`}
                            >
                              {renderItem(entry, index)}
                            </div>
                          ))
                        }
                      </TurnRow>,
                      // Delegated runs sit under the agent's own work, not
                      // among it: they are a second thing the turn is doing,
                      // and reading them as the first steps of the main trail
                      // is what made them look like its work.
                      ...foldSubagents.map(({ entry, index }) => (
                        <div
                          key={turnItemKey(entry)}
                          data-transcript-search-item
                          data-transcript-search-current={
                            isCurrentItem(entry) || undefined
                          }
                          className="flow-root pb-1"
                        >
                          {renderItem(entry, index)}
                        </div>
                      )),
                    ];
                  }
                  const row = (
                    <div
                      key={turnItemKey(item)}
                      data-transcript-search-item
                      data-transcript-search-current={
                        isCurrentItem(item) || undefined
                      }
                      className={`flow-root ${isCompactFollowUp(item, itemIndex) ? "pb-0" : "pb-1"}`}
                    >
                      {renderItem(item, itemIndex)}
                    </div>
                  );
                  // A launch's cards follow the reply after it once that reply
                  // has finished streaming (CSS holds them through its fade).
                  // That never reverts, so a report back reopening the turn
                  // does not take them away again.
                  const launches = launchCards.afterItem.get(itemIndex);
                  const cards =
                    launches &&
                    (settled ||
                      itemIndex < items.length - 1 ||
                      (item.type === "block" && !item.block.streaming))
                      ? [
                          renderLaunches(
                            launches,
                            `launches-${turnItemKey(item)}`,
                            "pb-3",
                          ),
                        ]
                      : [];
                  if (itemIndex !== foldLineAt) return [row, ...cards];
                  return [foldLineRow, row, ...cards];
                })
                .concat(
                  foldLineAt >= items.length
                    ? [
                        foldLineRow,
                        ...(live && !inlineWork && initialThinkingAt < 0
                          ? [
                              <InitialThinking
                                key="live-initial-thinking"
                                live={true}
                                blocks={turn.filter(isThinkingBlock)}
                                cwd={cwd}
                                backgroundTasks={backgroundTasks}
                                onOpenFile={onOpenFile}
                              />,
                            ]
                          : []),
                      ]
                    : [],
                )}
              {settled &&
                proposals
                  .filter((block) => block.orchestration?.status !== "planning")
                  .map((block) => (
                    <div
                      key={block.id}
                      className="px-4 pt-1 pb-2"
                      data-orchestration-result
                    >
                      <OrchestrationPreview block={block} busy={!!busy} />
                    </div>
                  ))}
              {/* Launches no reply followed wait for the turn to end. */}
              {settled && launchCards.atEnd.length > 0
                ? renderLaunches(
                    launchCards.atEnd,
                    "launches-end",
                    artifacts.length > 0 ? "pb-1" : "pb-3",
                  )
                : null}
              {settled && artifacts.length > 0 ? (
                <div
                  data-artifact-results
                  className="flex flex-col gap-2 px-4 pt-1 pb-3"
                >
                  {artifacts.map((card) => (
                    <ArtifactCard
                      key={card.id}
                      card={card}
                      onOpen={onOpenArtifact}
                    />
                  ))}
                </div>
              ) : null}
              {/* The accessory keeps the pane's props, which go stale once parked. */}
              {isLastTurn && latestTurnAccessory && !parked
                ? latestTurnAccessory
                : null}
              {settled &&
              !reactedOnly &&
              (durationMs != null ||
                standaloneReply ||
                (inlineWork && firstWork >= 0)) ? (
                <TurnDuration
                  revealOnHover={inlineWork}
                  elapsedMs={durationMs ?? null}
                  label={
                    standaloneReply ? (agentName ?? habit?.name) : undefined
                  }
                  metrics={hideTurnMetrics ? undefined : userBlock?.turnMetrics}
                  labelHidden={showFoldLine}
                  modelName={turnModelName}
                  completedAt={
                    habit?.at ??
                    (runs.length > 1 && lastRun?.startedAt != null
                      ? lastRun.startedAt + (lastRun.durationMs ?? 0)
                      : startedAt != null
                        ? startedAt + (durationMs ?? 0)
                        : undefined)
                  }
                  copyText={turnCopyText(
                    inlineWork
                      ? items.flatMap((item) =>
                          item.type === "block" ? [item.block] : [],
                        )
                      : turn,
                  )}
                  onSaveNote={onSaveNote}
                  onShowWork={
                    inlineWork && onShowWork
                      ? () => onShowWork(turnId, turn)
                      : undefined
                  }
                  workExpanded={activeWorkTurnId === turnId}
                  harness={turnHarness}
                  fromHarness={turnHarness}
                  fromModel={turnModel?.id}
                  onSecondOpinion={
                    onSecondOpinion
                      ? (target) => onSecondOpinion(target, turn)
                      : undefined
                  }
                  onHandoff={
                    onHandoff ? (target) => onHandoff(target, turn) : undefined
                  }
                />
              ) : null}
            </HistoryTurn>
          );
        })}
      </TranscriptContent>
      {onAddToChat || onSaveSelectionNote ? (
        <TranscriptSelectionMenu
          selection={selection}
          onAddToChat={onAddToChat}
          onAddToNotes={onSaveSelectionNote}
          onDismiss={dismissSelection}
        />
      ) : null}
    </div>
  );
}

function TranscriptContent({
  bottomAligned,
  children,
}: {
  bottomAligned: boolean;
  children: ReactNode;
}) {
  // The clip keeps the follow motion's in-flight offset out of scrollHeight.
  if (!bottomAligned) {
    return (
      <div className="mx-auto w-full min-w-0 max-w-4xl overflow-clip">
        <div
          data-transcript-content
          className="flex min-w-0 flex-col gap-1 pb-8"
        >
          {children}
        </div>
      </div>
    );
  }
  return (
    <div className="mx-auto flex min-h-full w-full min-w-0 max-w-4xl flex-col justify-end overflow-clip pb-8">
      <div
        data-transcript-content
        className="flex min-w-0 shrink-0 flex-col gap-1"
      >
        {children}
      </div>
    </div>
  );
}

// Keep hidden panes' local state, and catch up with current props on activation.
export const AgentTranscript = memo(
  function VisibleTranscript(props: Props) {
    const openUiHost = useMemo(
      () => ({
        cwd: props.cwd,
        busy: props.busy,
        onOpenFile: props.onOpenFile,
        onAction: props.onOpenUiAction,
      }),
      [props.cwd, props.busy, props.onOpenFile, props.onOpenUiAction],
    );
    return (
      <TranscriptVisibility.Provider value={props.visible ?? true}>
        <TranscriptPacing.Provider value={!props.bottomAligned}>
          <ToolDetailSession.Provider value={props.sessionId}>
            <OpenUiHostContext.Provider value={openUiHost}>
              <AgentTranscriptComponent {...props} />
            </OpenUiHostContext.Provider>
          </ToolDetailSession.Provider>
        </TranscriptPacing.Provider>
      </TranscriptVisibility.Provider>
    );
  },
  (previous, next) => {
    if (
      previous.visible === false &&
      next.visible === false &&
      previous.parked === next.parked
    )
      return true;
    const keys = Object.keys(next) as (keyof Props)[];
    return (
      keys.length === Object.keys(previous).length &&
      keys.every((key) => Object.is(previous[key], next[key]))
    );
  },
);

export const TranscriptBlock = memo(function TranscriptBlock({
  block,
  layout,
  bubbleTail = false,
  compactFollowUp = false,
  stackedOnPrevious = false,
  delivery,
  onRetryMessage,
  visible,
  revealOnMount,
  stickyIndex,
  underLine = false,
  embedded = false,
  cwd,
  localMedia = false,
  onApproval,
  onSaveNote,
  onSendDraft,
  onRemoveDraft,
  onOpenFile,
  onOpenDiff,
  onOpenPlan,
  onBuildPlan,
  planBusy,
  planHarness,
  planModel,
  planModelSettings,
  onEditLastTurn,
  editing = false,
}: {
  block: Block;
  layout: TranscriptLayout;
  bubbleTail?: boolean;
  compactFollowUp?: boolean;
  /** True when this message stacks onto the one above it. */
  stackedOnPrevious?: boolean;
  delivery?: MessageDelivery;
  onRetryMessage?: (blockId: string) => void;
  visible?: boolean;
  revealOnMount?: boolean;
  stickyIndex: number;
  /** True when something already sits directly above this in the turn. */
  underLine?: boolean;
  /** True when the parent surface already provides the horizontal gutter. */
  embedded?: boolean;
  cwd?: string;
  /** Show local images and videos a reply links to, as Mono chats do. */
  localMedia?: boolean;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onSaveNote?: (text: string) => void | Promise<void>;
  onSendDraft?: (block: Block) => boolean | void;
  onRemoveDraft?: (block: Block) => boolean | void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  onOpenPlan?: (blockId: string) => void;
  onBuildPlan?: (blockId: string, target?: PlanBuildTarget) => void;
  planBusy?: boolean;
  planHarness?: HarnessId;
  planModel?: string;
  planModelSettings?: Record<string, string>;
  onEditLastTurn?: () => void;
  editing?: boolean;
}) {
  if (block.role === "user") {
    return (
      <UserMessageBlock
        block={block}
        layout={layout}
        bubbleTail={bubbleTail}
        compactFollowUp={compactFollowUp}
        stackedOnPrevious={stackedOnPrevious}
        delivery={delivery}
        onRetryMessage={onRetryMessage}
        visible={visible ?? true}
        stickyIndex={stickyIndex}
        cwd={cwd}
        onEdit={onEditLastTurn}
        editing={editing}
        onSaveNote={onSaveNote}
        onSendDraft={onSendDraft}
        onRemoveDraft={onRemoveDraft}
      />
    );
  }

  if (block.role === "image") {
    return block.image ? <GeneratedImage image={block.image} /> : null;
  }

  if (block.role === "tool") {
    return (
      <ToolCall
        block={block}
        cwd={cwd}
        embedded={embedded}
        onApproval={onApproval}
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
      />
    );
  }

  if (block.role === "reasoning") {
    return null;
  }

  if (block.role === "tasks") {
    if (!block.taskList?.items.length) return null;
    return (
      <div className={embedded ? "py-1" : "px-4 py-1"}>
        <TaskListPreview
          items={block.taskList.items}
          explanation={block.taskList.explanation}
        />
      </div>
    );
  }

  if (block.role === "plan") {
    if (block.orchestration) return null;
    const legacyTasks = legacyTaskListFromText(block.text);
    if (legacyTasks) {
      return (
        <div className={embedded ? "py-1" : "px-4 py-1"}>
          <TaskListPreview items={legacyTasks} />
        </div>
      );
    }
    return (
      <div className={embedded ? "py-1" : "px-4 py-1"}>
        <PlanPreview
          text={block.text}
          streaming={block.streaming}
          busy={planBusy}
          plan={block.plan}
          harness={planHarness}
          model={planModel}
          modelSettings={planModelSettings}
          onOpen={onOpenPlan ? () => onOpenPlan(block.id) : undefined}
          onBuild={
            onBuildPlan ? (target) => onBuildPlan(block.id, target) : undefined
          }
        />
      </div>
    );
  }

  if (block.role === "approval") {
    return (
      <ToolCall
        block={block}
        cwd={cwd}
        embedded={embedded}
        onApproval={onApproval}
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
      />
    );
  }

  if (block.role === "handoff") {
    return <HandoffDivider block={block} />;
  }

  if (block.role === "system") {
    if (block.interjection) {
      return <InterjectionDivider block={block} />;
    }
    return (
      <div className={`${embedded ? "" : "px-4"} py-2 text-content/50`}>
        <pre className="min-w-0 whitespace-pre-wrap break-words">
          {block.text}
        </pre>
      </div>
    );
  }

  if (!block.text && block.streaming) return null;

  return (
    <div
      data-selectable-agent-response={block.streaming ? undefined : block.id}
      data-chat-message={block.id}
      data-chat-message-role="assistant"
      className={`min-w-0 pb-1 text-content ${embedded ? "" : "px-4"} ${underLine ? "pt-1" : "pt-3"}`}
    >
      <AgentMarkdown
        text={block.text}
        measurement={streamMeasurement(block)}
        streaming={block.streaming}
        revealOnMount={revealOnMount}
        cwd={cwd}
        onOpenFile={onOpenFile}
        localMedia={localMedia}
      />
    </div>
  );
});

/**
 * Animate one fold, then release its contents. Closed work must not retain
 * a component and DOM tree for every tool; only expansion builds those rows.
 * Visible rows stay out of Grid so they rewrap when their pane changes width.
 */
function TurnRow({
  folded,
  children,
}: {
  folded: boolean;
  children: ReactNode | (() => ReactNode);
}) {
  const [foldState, setFoldState] = useState<
    "open" | "opening" | "closing" | "closed"
  >(folded ? "closed" : "open");
  // A fold that changes as the tab hides or comes back jumps to where it is
  // going: nobody watched the change, and opening one on return would push
  // the whole reply below it down the screen.
  const visible = useContext(TranscriptVisibility);
  const wasVisible = useRef(visible);

  useLayoutEffect(() => {
    const animate = visible && wasVisible.current;
    wasVisible.current = visible;
    setFoldState((current) => {
      if (folded) {
        if (current === "closed") return current;
        return animate ? "closing" : "closed";
      }
      if (current === "open") return current;
      return animate ? "opening" : "open";
    });
  }, [folded, visible]);

  useEffect(() => {
    if (foldState !== "opening" && foldState !== "closing") return;
    // Hidden tabs and reduced-motion styles may never fire animationend.
    const timer = window.setTimeout(() => {
      setFoldState(folded ? "closed" : "open");
    }, 350);
    return () => window.clearTimeout(timer);
  }, [foldState, folded]);

  if (folded && foldState === "closed") return null;

  return (
    // `inert` keeps folded work out of tab order and off the screen reader.
    <div
      className="zen-fold-item"
      data-fold-state={foldState}
      inert={folded}
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget) return;
        setFoldState(folded ? "closed" : "open");
      }}
    >
      {/* Keep padding off the Grid item itself. Otherwise its 4px bottom
       * padding survives a 0fr track and every folded row leaves a gap. */}
      <div>
        <div className="pb-1">
          {typeof children === "function" ? children() : children}
        </div>
      </div>
    </div>
  );
}

/** A turn item's identity, stable as the group it names grows. */
function turnItemKey(item: TurnItem): string {
  return item.type === "block" ? item.block.id : item.blocks[0].id;
}

/**
 * Hold the reader's place while turns above the viewport change height. The
 * scroller opts out of native scroll anchoring, so late markdown, image or
 * disclosure sizing above the viewport needs an explicit correction. Loaded
 * turns use their real heights; scrolling alone must not cause corrections.
 */
function useTurnScrollAnchor(
  el: HTMLDivElement | null,
  enabled: boolean,
  stickToBottom: RefObject<boolean>,
  onAdjust: (el: HTMLElement) => void,
) {
  useLayoutEffect(() => {
    const inner = el?.querySelector("[data-transcript-content]");
    if (!enabled || !el || !inner) return;
    const heights = new WeakMap<Element, number>();
    const resize = new ResizeObserver((entries) => {
      // A parked transcript's scroller is detached and measures zero.
      if (!el.isConnected) return;
      const viewportTop = el.getBoundingClientRect().top;
      let shift = 0;
      let precedingDelta = 0;
      const byTurn = new Map(entries.map((entry) => [entry.target, entry]));
      // Entries can arrive out of order. Later turns already include the
      // height corrections of earlier turns in their new layout position.
      for (const turn of inner.children) {
        const entry = byTurn.get(turn);
        if (!entry) continue;
        const height =
          entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
        const previous = heights.get(entry.target);
        heights.set(entry.target, height);
        if (previous === undefined || stickToBottom.current) continue;
        // Only turns that sat wholly above the view. A turn the reader is
        // looking at grows downward from where they are reading.
        const top = entry.target.getBoundingClientRect().top - precedingDelta;
        if (top + previous <= viewportTop) shift += height - previous;
        precedingDelta += height - previous;
      }
      if (shift) {
        el.scrollTop += shift;
        onAdjust(el);
      }
    });
    let observed = new WeakSet<Element>();
    const observeTurns = () => {
      for (const turn of inner.children) {
        if (observed.has(turn) || !turn.classList.contains("transcript-turn"))
          continue;
        observed.add(turn);
        resize.observe(turn);
      }
    };
    const mutations = new MutationObserver((records) => {
      // Removal is rare (a rewind or edit), so start over rather than hold
      // detached turns. Re-observed turns report the height already stored.
      if (records.some((record) => record.removedNodes.length > 0)) {
        resize.disconnect();
        observed = new WeakSet();
      }
      observeTurns();
    });
    mutations.observe(inner, { childList: true });
    observeTurns();
    return () => {
      mutations.disconnect();
      resize.disconnect();
    };
  }, [el, enabled, stickToBottom, onAdjust]);
}

/**
 * Keep a live phase body on its newest step. Pinning happens in layout
 * before paint so the window follows without a visible hitch; only a real
 * wheel away from the bottom pauses that.
 */
export function useLivePhaseScroll(
  el: HTMLDivElement | null,
  enabled: boolean,
  steps: Block[],
) {
  const stickToBottom = useRef(true);
  const lastScrollTop = useRef(0);
  const wasEnabled = useRef(false);

  const pin = useCallback(() => {
    if (!el) return;
    stickToBottom.current = followsAfterScroll(
      el,
      lastScrollTop.current,
      stickToBottom.current,
    );
    if (stickToBottom.current) el.scrollTop = el.scrollHeight;
    lastScrollTop.current = el.scrollTop;
    markScrollEdges(el);
  }, [el]);

  useLayoutEffect(() => {
    if (!enabled) {
      wasEnabled.current = false;
      return;
    }
    if (!wasEnabled.current) {
      stickToBottom.current = true;
      lastScrollTop.current = el?.scrollTop ?? 0;
      wasEnabled.current = true;
    }
    pin();
  }, [el, enabled, pin, steps]);

  useEffect(() => {
    if (!el || !enabled) return;

    const onScroll = () => {
      stickToBottom.current = followsAfterScroll(
        el,
        lastScrollTop.current,
        stickToBottom.current,
      );
      lastScrollTop.current = el.scrollTop;
      markScrollEdges(el);
    };
    const onWheel = (e: WheelEvent) => {
      if (!nestedScrollAbsorbsWheel(el, e.deltaY)) return;
      if (e.deltaY < 0) stickToBottom.current = false;
      e.stopPropagation();
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: true });
    const inner = el.firstElementChild;
    const observer = new ResizeObserver(pin);
    if (inner) observer.observe(inner);
    pin();
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      observer.disconnect();
    };
  }, [el, enabled, pin]);
}

/** Flags the edges with more to scroll to, so only those fade. */
function markScrollEdges(el: HTMLElement) {
  const below = el.scrollHeight - el.clientHeight - el.scrollTop;
  el.dataset.fadeTop = String(el.scrollTop > 1);
  el.dataset.fadeBottom = String(below > 1);
}

function lastUserBlockId(blocks: Block[], managed = false): string | undefined {
  return turnUserBlock(blocks, managed)?.id;
}

function turnUserBlock(blocks: Block[], managed = false): Block | undefined {
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    if (block.role === "user" && (managed || !block.internal)) return block;
  }
  return undefined;
}

/**
 * Whether a Mono turn that ended in only a reaction stacks into the next
 * one: the next turn opens with a message of the user's own, in the same
 * stretch of time.
 */
function stacksAfterReaction(
  turn: Block[],
  next: Block[] | undefined,
  daySeparators: boolean,
): boolean {
  const start = next?.[0];
  return (
    !!start &&
    turn.some((block) => !!block.monoReaction) &&
    start.role === "user" &&
    !start.internal &&
    !start.monoHabit &&
    !(
      daySeparators &&
      start.startedAt != null &&
      opensNewStretch(start.startedAt, pulseAgentTurnLatestStart(turn))
    )
  );
}

function pulseAgentTurnUserBlock(
  blocks: Block[],
  deliveries?: ReadonlyMap<string, MessageDelivery>,
): Block | undefined {
  for (let index = blocks.length - 1; index >= 0; index--) {
    const block = blocks[index];
    if (
      block.role === "user" &&
      block.startedAt != null &&
      !deliveries?.has(block.id)
    )
      return block;
  }
  return blocks.find((block) => block.role === "user");
}

function sumDurations(durations: (number | undefined)[]): number | undefined {
  const known = durations.filter((ms): ms is number => ms != null);
  return known.length ? known.reduce((total, ms) => total + ms, 0) : undefined;
}

function userTurnCount(blocks: Block[], managed = false): number {
  return blocks.filter(
    (block) => block.role === "user" && (managed || !block.internal),
  ).length;
}

/** Whether `block` is a prompt sent so recently that its rise has not played. */
function justSent(block: Block | undefined): boolean {
  const at = block?.sentAt ?? block?.startedAt;
  return at != null && Date.now() - at < PROMPT_JUST_SENT_MS;
}

const PROMPT_JUST_SENT_MS = 1500;

const PROMPT_RISE_MS = 560;

// Keep in sync with the prompt-turn-reveal animation in index.css.
const PROMPT_REVEAL_MS = 320;

const PROMPT_FADE_MS = 480;

// Where the prompt starts, as a fraction of the viewport height from the top.
const PROMPT_RISE_FROM = 0.3;

/** Fades the prompt in while sliding it from the upper viewport to its row. */
function riseIntoAnchor(scroller: HTMLElement | null, blockId: string) {
  if (!scroller) return;
  const row = scroller?.querySelector<HTMLElement>(
    `[data-prompt-anchor="${CSS.escape(blockId)}"]`,
  );
  if (!row) {
    // Retained turns attach their portal before mounting its children. Wait
    // for that commit so the prompt keeps its existing entry animation.
    let cancel: (() => void) | undefined;
    const observer = new MutationObserver(() => {
      if (
        !scroller.querySelector(`[data-prompt-anchor="${CSS.escape(blockId)}"]`)
      )
        return;
      observer.disconnect();
      cancel = riseIntoAnchor(scroller, blockId);
    });
    observer.observe(scroller, { subtree: true, childList: true });
    return () => {
      observer.disconnect();
      cancel?.();
    };
  }
  if (typeof row.animate !== "function") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const view = scroller.getBoundingClientRect();
  const dy =
    view.top + view.height * PROMPT_RISE_FROM - row.getBoundingClientRect().top;
  if (dy <= 1) return;
  const animation = row.animate(
    [{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }],
    { duration: PROMPT_RISE_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
  // The fade gets its own gentler curve; on the rise's sharp ease-out it
  // would be over before the eye catches it.
  const fade = row.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: PROMPT_FADE_MS,
    easing: "ease-out",
  });
  // The rest of the turn waits until the prompt lands, then fades in.
  const turn = row.closest<HTMLElement>(".transcript-turn");
  let revealTimer: ReturnType<typeof setTimeout> | undefined;
  turn?.setAttribute("data-prompt-rise", "rising");
  animation.onfinish = () => {
    turn?.setAttribute("data-prompt-rise", "revealing");
    revealTimer = setTimeout(
      () => turn?.removeAttribute("data-prompt-rise"),
      PROMPT_REVEAL_MS,
    );
  };
  return () => {
    animation.cancel();
    fade.cancel();
    clearTimeout(revealTimer);
    turn?.removeAttribute("data-prompt-rise");
  };
}

function followsAfterScroll(
  el: HTMLElement,
  previousTop: number,
  following: boolean,
): boolean {
  const movement = el.scrollTop - previousTop;
  if (movement === 0 || scrollClampedToBottom(el, previousTop))
    return following;
  // A small downward reversal while reading inside the bottom margin must
  // not restart following. Resume only when the reader reaches the end.
  return movement > 0 && el.scrollHeight - el.scrollTop - el.clientHeight <= 1;
}

function isNearBottom(el: HTMLElement, threshold = NEAR_BOTTOM_PX): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= threshold;
}

function scrollClampedToBottom(el: HTMLElement, previousTop: number): boolean {
  const bottom = Math.max(0, el.scrollHeight - el.clientHeight);
  return previousTop > bottom && Math.abs(el.scrollTop - bottom) < 1;
}

function pinToBottom(el: HTMLElement | null) {
  if (!el) return;
  el.scrollTop = el.scrollHeight;
}

/**
 * Keep the live turn's min-height in lockstep with the visible transcript.
 * The content's top padding comes off too, so an anchored prompt rests as far
 * below the top fade as the first message does.
 */
function syncTranscriptViewport(el: HTMLElement | null) {
  if (!el || el.clientHeight <= 0) return;
  const inner = el.querySelector<HTMLElement>("[data-transcript-content]");
  const style = inner ? getComputedStyle(inner) : null;
  const pad = style
    ? (Number.parseFloat(style.paddingBottom) || 0) +
      (Number.parseFloat(style.paddingTop) || 0)
    : 0;
  const next = `${Math.max(0, el.clientHeight - pad)}px`;
  const anchors = inner?.querySelectorAll<HTMLElement>(
    ":scope > .transcript-turn-anchor",
  );
  // Changing the inherited value restyles the whole history. While a pane
  // slides, only the anchored turn follows; the rest catches up once at
  // the end.
  if (layoutTransitionActive()) {
    anchors?.forEach((anchor) =>
      anchor.style.setProperty("--transcript-viewport", next),
    );
    return;
  }
  anchors?.forEach((anchor) =>
    anchor.style.removeProperty("--transcript-viewport"),
  );
  if (el.style.getPropertyValue("--transcript-viewport") === next) return;
  el.style.setProperty("--transcript-viewport", next);
}
