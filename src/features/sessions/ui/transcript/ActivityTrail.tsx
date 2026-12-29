import { ChevronRight, CircleDashed, Minus, PenLine, Bot, Search, Terminal, Wrench } from "../../../../shared/ui/icons";
import { memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useToolDetail } from "../useToolDetail";
import { ThoughtLine } from "../../../../shared/ui/ThoughtLine";
import type { ApprovalDecision } from "../../../../integrations/harness";
import { isExecuteTool } from "../../../../integrations/harness/core/preview";
import { Shimmer } from "../../../../shared/ui/Shimmer";
import { PulseCodeLogo } from "../../../../shared/ui/PulseCodeLogo";
import type { Block } from "../../model/session";
import { TranscriptVisibility } from "../transcriptVisibility";
import { AgentMarkdown } from "../AgentMarkdown";
import { activityPhaseTitle, buildActivityPhases, isSubagentBlock, isThinkingBlock, isProseBlock, needsApproval, proseSummary, toolCallLabel, toolCallState } from "../../model/transcriptActivity";
import type { ActivityPhase, ActivityPhaseKind, ToolCallState } from "../../model/transcriptActivity";
import { pulseAgentCodeToolCall, pulseAgentCodeWorkSummary } from "../../model/monocodeToolCall";
import type { PulseCodeToolCall } from "../../model/monocodeToolCall";
import { TranscriptBlock, useLivePhaseScroll } from "../AgentTranscript";
import { SubagentRow, headlineHasMore } from "./SubagentStack";
import { INTERJECTION_BODY, interjectionChrome, interjectionDisplayText } from "./Dividers";
import { extractDynamicThinking } from "./TurnPrimitives";
import { ApprovalControls, ToolCallStatusIcon, ToolCallSummary } from "./ToolCall";

/*
 * Tool calls often land in a burst. Each arrival waits for the one before it
 * to finish its whole entrance — rail, branch, row — before starting its own.
 * The first few play at STEP_ENTRANCE_MS; a queue running past
 * STEP_QUEUE_CALM_MS plays the rest faster, down to STEP_ENTRANCE_MIN_MS by
 * STEP_QUEUE_MS, so a long burst still catches up.
 */
const STEP_ENTRANCE_MS = 480;

const STEP_ENTRANCE_MIN_MS = 160;

const STEP_QUEUE_CALM_MS = 960;

const STEP_QUEUE_MS = 2000;

/** How long after its tab returns a group's arriving steps count as history. */
const STEP_CATCH_UP_MS = 400;

export const LOADING_OUTPUT = "Loading output…";

/**
 * The turn's work as phases. Related reasoning and calls stay together while
 * assistant prose remains outside as full-size transcript text. The phase the
 * agent is in stays open, with new steps scrolling inside a short window; the
 * moment it moves on the phase folds back to its header.
 */
export type ActivityPhasesProps = {
  blocks: Block[];
  cwd?: string;
  done?: boolean;
  /** False inside a nested panel, which supplies its own gutter. */
  padded?: boolean;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  onOpenSubagent?: (blockId: string) => void;
};

export const ActivityPhases = memo(function ActivityPhases({
  blocks,
  cwd,
  done,
  padded = true,
  onApproval,
  onOpenFile,
  onOpenDiff,
  onOpenSubagent,
}: ActivityPhasesProps) {
  const phases = useMemo(() => buildActivityPhases(blocks), [blocks]);

  return (
    <div className={`flex min-w-0 flex-col gap-1 ${padded ? "px-4" : ""}`}>
      {phases.map((phase, index) => (
        <ActivityPhaseGroup
          key={phase.id}
          phase={phase}
          cwd={cwd}
          active={!done && index === phases.length - 1}
          onApproval={onApproval}
          onOpenFile={onOpenFile}
          onOpenDiff={onOpenDiff}
          onOpenSubagent={onOpenSubagent}
        />
      ))}
    </div>
  );
}, sameActivity);

/**
 * A settled group is the same calls it was on the last token. Comparing the
 * blocks themselves keeps every earlier turn out of the streaming re-render,
 * which is most of what makes a long transcript stutter while the agent works.
 */
export function sameActivity(a: ActivityPhasesProps, b: ActivityPhasesProps): boolean {
  return (
    a.cwd === b.cwd &&
    a.done === b.done &&
    a.padded === b.padded &&
    a.onApproval === b.onApproval &&
    a.onOpenFile === b.onOpenFile &&
    a.onOpenDiff === b.onOpenDiff &&
    a.onOpenSubagent === b.onOpenSubagent &&
    a.blocks.length === b.blocks.length &&
    a.blocks.every((block, index) => block === b.blocks[index])
  );
}

/** Full turn activity in transcript order, without the chat's work folding. */
export function PulseAgentActivityTrail({
  blocks,
  live = false,
  cwd,
  onApproval,
  onOpenFile,
  onOpenDiff,
}: Omit<ActivityPhasesProps, "done" | "padded"> & { live?: boolean }) {
  const steps = blocks.filter(
    (block) =>
      !block.internal &&
      !block.draft &&
      block.role !== "user" &&
      block.role !== "handoff" &&
      (block.text.trim() ||
        block.tool ||
        block.image ||
        block.taskList ||
        block.plan),
  );
  // What it said reads as text; the work between hangs on a short timeline.
  const segments: { prose: boolean; blocks: Block[] }[] = [];
  for (const block of steps) {
    const prose = isProseBlock(block);
    const last = segments[segments.length - 1];
    if (last && !prose && !last.prose) last.blocks.push(block);
    else segments.push({ prose, blocks: [block] });
  }
  return (
    <ol
      aria-label="Activity in chronological order"
      className="flex min-w-0 flex-col gap-3"
    >
      {segments.map((segment) => {
        const first = segment.blocks[0];
        if (segment.prose)
          return (
            <li
              key={first.id}
              data-pulse-activity-block={first.id}
              className="pulse-activity-prose min-w-0 px-1 text-content/80"
            >
              <AgentMarkdown
                text={first.text}
                cwd={cwd}
                onOpenFile={onOpenFile}
                className="pulse-run-report"
              />
            </li>
          );
        return (
          <li
            key={first.id}
            className="pulse-activity-steps flex min-w-0 flex-col px-1"
          >
            {segment.blocks.map((block, step) => (
              <div
                key={block.id}
                data-pulse-activity-block={block.id}
                className="relative min-w-0 pl-4"
              >
                {/* The rail runs between the steps' dots, not past the ends. */}
                <span
                  aria-hidden="true"
                  className={`absolute left-[2.5px] w-px bg-content/12 ${
                    step === 0 ? "top-[13px]" : "top-0"
                  } ${
                    step === segment.blocks.length - 1 ? "h-[13px]" : "bottom-0"
                  } ${segment.blocks.length === 1 ? "hidden" : ""}`}
                />
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-[10px] size-1.5 rounded-full bg-content/25"
                />
                {block.role === "plan" ||
                block.role === "tasks" ||
                block.role === "image" ? (
                  <TranscriptBlock
                    block={block}
                    layout="full"
                    stickyIndex={steps.indexOf(block)}
                    embedded
                    cwd={cwd}
                  />
                ) : (
                  <ActivityRow
                    block={block}
                    live={live}
                    cwd={cwd}
                    onApproval={onApproval}
                    onOpenFile={onOpenFile}
                    onOpenDiff={onOpenDiff}
                  />
                )}
              </div>
            ))}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * One phase: a header the whole group hangs off, and the steps under it on a
 * rail. Folding is automatic — the group opens while it is the live one and
 * closes when the agent moves on — until you click, after which it stays where
 * you put it. A step still waiting on you keeps the group open regardless.
 * While live, the open body stays a short scrolling window pinned to the
 * newest step; after the turn settles an opened group is full height again.
 */
function ActivityPhaseGroup({
  phase,
  cwd,
  active,
  onApproval,
  onOpenFile,
  onOpenDiff,
  onOpenSubagent,
}: {
  phase: ActivityPhase;
  cwd?: string;
  active: boolean;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  onOpenSubagent?: (blockId: string) => void;
}) {
  const [override, setOverride] = useState<boolean | null>(null);
  const waiting = phase.steps.some(needsApproval);
  const open = waiting || (override ?? active);
  const [liveScroller, setLiveScroller] = useState<HTMLDivElement | null>(null);
  // A hidden tab stays as it was, open and live, so coming back neither
  // unfolds the group again nor plays in the steps that ran meanwhile. Those
  // land a render or two after the tab shows, once the app delivers what it
  // held back, so the return is a short window rather than one render. The
  // detached window lost its offset, so it pins again on return.
  const visible = useContext(TranscriptVisibility);
  const wasVisible = useRef(visible);
  const returnedAt = useRef(-Infinity);
  const returning =
    !visible ||
    !wasVisible.current ||
    performance.now() - returnedAt.current < STEP_CATCH_UP_MS;
  useLayoutEffect(() => {
    if (visible && !wasVisible.current) returnedAt.current = performance.now();
    wasVisible.current = visible;
  }, [visible]);
  useLivePhaseScroll(liveScroller, active && open && visible, phase.steps);
  // Steps already here when the group mounted, that landed while it was
  // folded, or while its tab was hidden, are history: only a step you watch
  // arrive gets the entrance.
  const settled = useRef<Set<Block["id"]> | null>(null);
  settled.current ??= new Set(phase.steps.map((step) => step.id));
  useEffect(() => {
    for (const step of phase.steps) settled.current?.add(step.id);
  }, [phase.steps]);
  const turnFor = useStepQueue();
  const title = activityPhaseTitle(phase, active);
  const pulseAgentCodePhase = !!pulseAgentCodeWorkSummary(phase.steps, active);
  // Opening a group on purpose is also how you read the line that titled it,
  // whole. The auto-open while it runs is a live view, not a reading one, and
  // a one-line note the header already shows in full has nothing to add.
  const headline =
    override === true && phase.headline && headlineHasMore(phase.headline)
      ? phase.headline
      : undefined;
  const inert = phase.steps.length === 0 && !headlineHasMore(phase.headline);

  // A lone call the agent never introduced is not a group: a header repeating
  // the single row under it says nothing twice.
  if (!phase.headline && phase.steps.length === 1) {
    return (
      <div className="flex min-w-0 items-start gap-1.5">
        {pulseAgentCodePhase ? null : (
          <ActivityPhaseIcon kind={phase.kind} className="mt-[7px]" />
        )}
        <div className="min-w-0 flex-1">
          <ActivityRow
            block={phase.steps[0]}
            cwd={cwd}
            live={active}
            onApproval={onApproval}
            onOpenFile={onOpenFile}
            onOpenDiff={onOpenDiff}
            onOpenSubagent={onOpenSubagent}
          />
        </div>
      </div>
    );
  }

  const label = active ? (
    <Shimmer className="min-w-0 truncate font-sans text-sm" duration={1.6}>
      {title}
    </Shimmer>
  ) : (
    // Dimmed to sit with the icons: the work is chrome around the answer, and
    // only the answer reads at full strength.
    <span className="min-w-0 flex-1 truncate font-sans text-sm text-content/50 transition-colors duration-200 group-hover:text-content/80">
      {title}
    </span>
  );

  // A line the agent wrote with nothing under it is just that line.
  if (inert) {
    return (
      <div className="flex min-w-0 items-center gap-1.5 py-1">
        <ActivityPhaseIcon kind={phase.kind} />
        {label}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-label={
          open ? `Hide the steps for ${title}` : `Show the steps for ${title}`
        }
        onClick={() => setOverride(!open)}
        className="group -mx-1.5 flex w-[calc(100%+0.75rem)] min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors duration-150 hover:bg-content/[0.04] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-content/40"
      >
        <span className="flex size-3.5 shrink-0 items-center justify-center">
          {pulseAgentCodePhase ? (
            <PulseCodeMark className="size-3.5" />
          ) : (
            <ActivityPhaseIcon kind={phase.kind} />
          )}
        </span>
        {label}
        <ChevronRight
          className={`size-3.5 shrink-0 text-content/40 transition-transform duration-200 group-hover:text-content/70 ${
            open ? "rotate-90 text-content/60" : ""
          }`}
          strokeWidth={1.75}
        />
      </button>
      <div className="zen-phase-body" data-open={open}>
        {open ? (
          <div
            ref={setLiveScroller}
            className={active || !open ? "zen-phase-live" : undefined}
          >
            <div className="flex min-w-0 flex-col pr-1.5">
              {headline ? (
                <div className="zen-phase-step py-1">
                  <AgentMarkdown
                    className={
                      headline.role === "reasoning"
                        ? "agent-reasoning"
                        : undefined
                    }
                    text={headline.text}
                    cwd={cwd}
                    onOpenFile={onOpenFile}
                  />
                </div>
              ) : null}
              {phase.steps.map((block) => {
                const arriving =
                  active && !returning && !settled.current?.has(block.id);
                return (
                  <PhaseStep
                    key={block.id}
                    live={active}
                    turn={arriving ? turnFor(block.id) : undefined}
                  >
                    <ActivityRow
                      block={block}
                      cwd={cwd}
                      live={active}
                      onApproval={onApproval}
                      onOpenFile={onOpenFile}
                      onOpenDiff={onOpenDiff}
                      onOpenSubagent={onOpenSubagent}
                    />
                  </PhaseStep>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

type StepTurn = { wait: number; pace: number };

/**
 * A group's queue of arriving steps: how long each one waits for the step
 * before it to finish, and how long its own entrance then takes. A step keeps
 * the turn it was first given however often the group renders.
 */
function useStepQueue() {
  const queue = useRef({ next: 0, turns: new Map<Block["id"], StepTurn>() });

  return (id: Block["id"]) => {
    const { turns } = queue.current;
    let turn = turns.get(id);
    if (!turn) {
      const now = performance.now();
      const start = Math.max(now, queue.current.next);
      const wait = start - now;
      const backlog =
        (STEP_QUEUE_MS - wait) / (STEP_QUEUE_MS - STEP_QUEUE_CALM_MS);
      const pace = Math.max(
        STEP_ENTRANCE_MIN_MS,
        STEP_ENTRANCE_MS * Math.min(1, backlog),
      );
      queue.current.next = start + pace;
      turn = { wait, pace };
      turns.set(id, turn);
    }
    return turn;
  };
}

/**
 * One step on a phase's rail. A step that lands while you watch makes room
 * first — what is below glides down, the rail runs into the gap and branches
 * off — and only then does the row fade in. One that lands behind others
 * stays out of the layout until its turn. The grid and clipping that does
 * that come off once the row has settled, so nothing inside stays clipped.
 */
function PhaseStep({
  live,
  turn: arrival,
  children,
}: {
  live: boolean;
  /** Set only on the render a step arrives in; later renders drop it. */
  turn?: StepTurn;
  children: ReactNode;
}) {
  const [turn] = useState(arrival);
  const [stage, setStage] = useState<"waiting" | "entering" | "settled">(() =>
    !turn ? "settled" : turn.wait > 0 ? "waiting" : "entering",
  );

  useEffect(() => {
    if (stage !== "waiting" || !turn) return;
    const timer = window.setTimeout(() => setStage("entering"), turn.wait);
    return () => window.clearTimeout(timer);
  }, [stage, turn]);

  // A hidden tab's animations stop where they are and start over when it
  // shows again, so an entrance cut short by leaving would play again on
  // return. Leaving finishes it instead.
  const visible = useContext(TranscriptVisibility);
  useLayoutEffect(() => {
    if (!visible && stage !== "settled") setStage("settled");
  }, [visible, stage]);

  return (
    <div
      className="zen-phase-step"
      style={
        turn
          ? ({ "--step-ms": `${Math.round(turn.pace)}ms` } as CSSProperties)
          : undefined
      }
      data-live={live || undefined}
      data-waiting={stage === "waiting" || undefined}
      data-entering={stage === "entering" || undefined}
      onAnimationEnd={(e) => {
        // The row's own fade is the last beat; nested rails bubble theirs.
        if (
          e.animationName === "zen-step-in" &&
          (e.target as Element).parentElement === e.currentTarget
        ) {
          setStage("settled");
        }
      }}
    >
      {children}
    </div>
  );
}

/** What the group was for, at a glance: look, change, run, think. */
export function ActivityPhaseIcon({
  kind,
  className = "",
}: {
  kind: ActivityPhaseKind;
  className?: string;
}) {
  const props = {
    className: `size-3.5 shrink-0 text-content/45 ${className}`,
    strokeWidth: 1.75,
  };
  if (kind === "edit") return <PenLine {...props} />;
  if (kind === "research") return <Search {...props} />;
  if (kind === "run") return <Terminal {...props} />;
  if (kind === "agent") return <Bot {...props} />;
  if (kind === "think") return null;
  if (kind === "other") return <Wrench {...props} />;
  return <Minus {...props} />;
}

/**
 * One step of the agent's work, whatever that step was: a tool call, a thought,
 * a paragraph. In a phase the rail draws the bullet, so the row drops its own
 * leading icon and leans on the rail instead.
 */
function ActivityRow({
  block,
  cwd,
  live = false,
  onApproval,
  onOpenFile,
  onOpenDiff,
  onOpenSubagent,
}: {
  block: Block;
  cwd?: string;
  live?: boolean;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  onOpenSubagent?: (blockId: string) => void;
}) {
  if (isThinkingBlock(block)) {
    return (
      <ActivityThinkingRow
        block={block}
        cwd={cwd}
        expandable
        bare
        onOpenFile={onOpenFile}
      />
    );
  }
  if (block.interjection) {
    return <ActivityInterjectionRow block={block} />;
  }
  if (block.role === "system") {
    return <ActivityStatusRow block={block} />;
  }
  if (isProseBlock(block)) {
    return (
      <ActivityNoteRow
        block={block}
        cwd={cwd}
        bare
        expandable
        onOpenFile={onOpenFile}
      />
    );
  }
  // Only a settled turn routes a delegated run here; live turns pin the row
  // outside the trail. Either way it is the same row, so it still opens onto
  // the agent's own work.
  if (isSubagentBlock(block)) {
    return (
      <SubagentRow
        block={block}
        cwd={cwd}
        live={live}
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
        onOpenSubagent={onOpenSubagent}
      />
    );
  }
  return (
    <ActivityToolRow
      block={block}
      cwd={cwd}
      live={live}
      bare
      onApproval={onApproval}
      onOpenFile={onOpenFile}
      onOpenDiff={onOpenDiff}
    />
  );
}

/** A status row folded into the trail: one muted line, nothing to open. */
function ActivityStatusRow({ block }: { block: Block }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 py-1">
      <span
        title={block.text}
        className="min-w-0 flex-1 truncate font-sans text-sm text-content/50"
      >
        {block.text.trim()}
      </span>
    </div>
  );
}

/**
 * An interjection inside the work trail: one compact line naming where it came
 * from and what it said. It opens on a click, so folding the work never costs
 * you a note you wanted to read.
 */
function ActivityInterjectionRow({ block }: { block: Block }) {
  const [open, setOpen] = useState(false);
  const meta = block.interjection;
  if (!meta) return null;
  const displayText = interjectionDisplayText(meta, block.text);
  const chrome = interjectionChrome(meta);
  const summary = proseSummary(displayText);
  const label = (
    <span className="min-w-0 flex-1 truncate font-sans text-sm">
      <span className="text-content/55">{chrome.label}</span>
      {chrome.severityText ? (
        <span className={`text-[11px] ${chrome.severityClass}`}>
          {" "}
          {chrome.severityText}
        </span>
      ) : null}
      {summary ? (
        <span className="text-content/50 transition-colors duration-200 group-hover:text-content/75">
          {" · "}
          {summary}
        </span>
      ) : null}
    </span>
  );

  if (!displayText.trim()) {
    return (
      <div
        aria-label={`${chrome.label} note`}
        className="flex min-w-0 items-center gap-1.5 py-1"
      >
        {label}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-label={
          open ? `Hide the ${chrome.label} note` : `${chrome.label}: ${summary}`
        }
        onClick={() => setOpen((value) => !value)}
        className="group flex min-w-0 items-center gap-1.5 py-1 text-left"
      >
        {label}
      </button>
      {open ? (
        <div className="min-w-0 pb-2">
          <pre className={INTERJECTION_BODY}>{displayText}</pre>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The line that keeps a long think from reading as a stall. Opening the fold
 * around it does not open the thought itself — reasoning is only ever read on
 * purpose, one line until you ask for it.
 */
function ActivityThinkingRow({
  block,
  cwd,
  expandable = false,
  bare = false,
  onOpenFile,
}: {
  block: Block;
  cwd?: string;
  expandable?: boolean;
  bare?: boolean;
  onOpenFile?: (path: string) => void;
}) {
  const text = proseSummary(block.text) || "Thinking";
  const streaming = Boolean(block.streaming);
  const [wasStreaming, setWasStreaming] = useState(streaming);
  useEffect(() => {
    if (streaming) setWasStreaming(true);
  }, [streaming]);
  const { steps, reasoningMarkdown } = extractDynamicThinking([block], cwd);
  const hasLongBody =
    Boolean(reasoningMarkdown) &&
    (reasoningMarkdown.includes("\n") || reasoningMarkdown.length > 100);

  if (!expandable) {
    return (
      <div
        aria-label={`Thinking: ${text}`}
        className={`min-w-0 py-1 ${bare ? "text-content/75 font-normal" : "text-content/70"}`}
      >
        <ThoughtLine
          working={streaming}
          label={text}
          doneLabel={text}
          glyph={bare ? "none" : "pulsecode"}
          steps={steps}
          collapsible={steps.length > 0}
          defaultOpen={false}
          collapseOnSettle
          showTimer={streaming || wasStreaming}
          fontSize={bare ? 14 : 13.5}
          breathPeriod={1.6}
          breathDepth={0.38}
          settleDuration={350}
        />
      </div>
    );
  }

  return (
    <div
      className={`min-w-0 py-1 ${bare ? "text-content/75 font-normal" : "text-content/70"}`}
    >
      <ThoughtLine
        working={streaming}
        label={text}
        doneLabel={text}
        glyph={bare ? "none" : "pulsecode"}
        steps={steps}
        collapsible
        defaultOpen={streaming}
        collapseOnSettle
        showTimer={streaming || wasStreaming}
        fontSize={bare ? 14 : 13.5}
        breathPeriod={1.6}
        breathDepth={0.38}
        settleDuration={350}
      >
        {hasLongBody || steps.length === 0 ? (
          <AgentMarkdown
            className="agent-reasoning"
            text={block.text}
            cwd={cwd}
            onOpenFile={onOpenFile}
          />
        ) : null}
      </ThoughtLine>
    </div>
  );
}

/**
 * A line the agent wrote mid-run, kept to one line. It opens on click, so
 * folding the work never costs you a paragraph you wanted to read.
 */
function ActivityNoteRow({
  block,
  cwd,
  bare = false,
  expandable = false,
  onOpenFile,
}: {
  block: Block;
  cwd?: string;
  bare?: boolean;
  expandable?: boolean;
  onOpenFile?: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const text = proseSummary(block.text);
  const icon = bare ? null : (
    <Minus className="size-3.5 shrink-0 text-content/50" strokeWidth={1.75} />
  );

  if (!expandable) {
    return (
      <div
        aria-label={`Agent said: ${text}`}
        className="flex min-w-0 items-center gap-1.5 py-1"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate font-sans text-sm text-content/70">
          {text}
        </span>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? "Hide the full note" : `Agent said: ${text}`}
        onClick={() => setOpen((value) => !value)}
        className="group -mx-1.5 flex w-[calc(100%+0.75rem)] min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors duration-150 hover:bg-content/[0.04] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-content/40"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate font-sans text-sm text-content/75 transition-colors duration-150 group-hover:text-content">
          {text}
        </span>
        <ChevronRight
          className={`size-3.5 shrink-0 text-content/30 transition-all duration-150 group-hover:text-content/65 ${
            open ? "rotate-90 opacity-100 text-content/55" : "opacity-0 group-hover:opacity-100"
          }`}
          strokeWidth={1.75}
        />
      </button>
      {open ? (
        <div className="mt-0.5 mb-1.5 min-w-0 rounded-md border border-content/[0.06] bg-content/[0.03] px-2.5 py-2">
          <AgentMarkdown text={block.text} cwd={cwd} onOpenFile={onOpenFile} />
        </div>
      ) : null}
    </div>
  );
}

function ActivityToolRow({
  block,
  cwd,
  live = false,
  bare = false,
  onApproval,
  onOpenFile,
  onOpenDiff,
}: {
  block: Block;
  cwd?: string;
  live?: boolean;
  bare?: boolean;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  const [errorOpen, setErrorOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const output = useToolDetail(block, errorOpen || detailOpen);
  const appCall = pulseAgentCodeToolCall(block);
  if (appCall) {
    return (
      <PulseCodeCallRow block={block} call={appCall} onApproval={onApproval} />
    );
  }
  const label = toolCallLabel(block, cwd);
  const state = toolCallState(block);
  const pending = needsApproval(block);
  const errorDetail =
    !pending && state === "rejected"
      ? output.omitted
        ? (output.detail?.trim() ?? LOADING_OUTPUT)
        : output.detail?.trim()
      : undefined;
  const isExecute =
    block.tool?.preview?.kind === "shell" ||
    isExecuteTool(block.tool?.kind, label);
  const rawCommand = (block.text || block.tool?.title || "").trim();
  const hasLongCommand =
    isExecute && (label.length > 60 || rawCommand.includes("\n"));
  const inlineOutput =
    output.detail?.trim() ?? block.tool?.preview?.output?.trim() ?? "";
  const canExpandCommand =
    !pending &&
    !errorDetail &&
    isExecute &&
    (hasLongCommand || output.omitted || !!inlineOutput);
  const expandedCommandBody = canExpandCommand
    ? [
        hasLongCommand ? rawCommand : "",
        output.pending ? LOADING_OUTPUT : inlineOutput,
      ]
        .filter(Boolean)
        .join("\n\n") || label
    : "";
  const bareLeadingIcon = bare
    ? live && state === "pending" && !pending
      ? (
        <CircleDashed
          className="size-3 shrink-0 text-content/55 zen-tool-spin"
          strokeWidth={1.75}
        />
      )
      : isExecute && state !== "rejected"
        ? (
          <Terminal
            className="size-3 shrink-0 text-content/40 transition-colors duration-150 group-hover:text-content/65"
            strokeWidth={1.75}
          />
        )
        : null
    : null;
  const expandedCmdText = hasLongCommand ? rawCommand : "";
  const expandedOutputText = output.pending ? LOADING_OUTPUT : inlineOutput;
  const summary = (
    <ToolCallSummary
      label={label}
      preview={block.tool?.preview}
      toolKind={block.tool?.kind}
      cwd={cwd}
      chip={bare}
      failed={state === "rejected"}
      status={state}
      onOpenFile={onOpenFile}
      onOpenDiff={onOpenDiff}
    />
  );

  return (
    <div className="flex min-w-0 flex-col">
      {errorDetail ? (
        <div
          aria-label={`Failed tool call: ${label}`}
          className="group -mx-1.5 flex w-[calc(100%+0.75rem)] min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors duration-150 hover:bg-red-500/[0.06]"
        >
          {bare ? bareLeadingIcon : <ActivityToolIcon state={state} live={live} />}
          <div
            className="flex min-w-0 flex-1 cursor-pointer"
            onClick={() => setErrorOpen((value) => !value)}
          >
            {summary}
          </div>
          <ToolCallStatusIcon state={state} />
          <button
            type="button"
            aria-expanded={errorOpen}
            aria-label={`${errorOpen ? "Hide" : "Show"} error details for ${label}`}
            onClick={() => setErrorOpen((value) => !value)}
            className="-m-1 shrink-0 rounded p-1 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-content/40"
          >
            <ChevronRight
              className={`size-3.5 text-red-400/60 transition-transform ${errorOpen ? "rotate-90" : ""}`}
              strokeWidth={1.75}
            />
          </button>
        </div>
      ) : canExpandCommand ? (
        <button
          type="button"
          aria-expanded={detailOpen}
          aria-label={`${detailOpen ? "Hide" : "Show"} command details for ${label}`}
          onClick={() => setDetailOpen((value) => !value)}
          className="group -mx-1.5 flex w-[calc(100%+0.75rem)] min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors duration-150 hover:bg-content/[0.04] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-content/40"
        >
          {bare ? bareLeadingIcon : <ActivityToolIcon state={state} live={live} />}
          {summary}
          {pending ? null : <ToolCallStatusIcon state={state} />}
          <ChevronRight
            className={`size-3.5 shrink-0 text-content/40 transition-transform duration-150 group-hover:text-content/70 ${
              detailOpen ? "rotate-90 text-content/60" : ""
            }`}
            strokeWidth={1.75}
          />
        </button>
      ) : (
        <div
          aria-label={`Tool call: ${label}`}
          className="group -mx-1.5 flex w-[calc(100%+0.75rem)] min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors duration-150 hover:bg-content/[0.03]"
        >
          {bare ? bareLeadingIcon : <ActivityToolIcon state={state} live={live} />}
          {summary}
          {pending ? null : <ToolCallStatusIcon state={state} />}
        </div>
      )}
      {pending ? (
        <ApprovalControls block={block} onApproval={onApproval} />
      ) : null}
      {errorOpen && errorDetail ? (
        <pre
          className={`mt-0.5 mb-1 min-w-0 whitespace-pre-wrap break-words rounded-md border border-red-400/20 bg-red-500/[0.05] px-2.5 py-2 font-mono text-[12px] leading-5 text-red-400/85 ${bare ? "" : "ml-5"}`}
        >
          {errorDetail}
        </pre>
      ) : detailOpen && expandedCommandBody ? (
        <div
          className={`mt-0.5 mb-1.5 max-h-56 min-w-0 overflow-auto rounded-md border border-content/[0.07] bg-content/[0.04] px-2.5 py-2 font-mono text-[12px] leading-5 ${bare ? "" : "ml-5"}`}
        >
          {expandedCmdText ? (
            <pre className="whitespace-pre-wrap break-words text-content/85">
              {expandedCmdText}
            </pre>
          ) : null}
          {expandedOutputText ? (
            <pre
              className={`whitespace-pre-wrap break-words text-content/65 ${
                expandedCmdText ? "mt-2 border-t border-content/[0.07] pt-2" : ""
              }`}
            >
              {expandedOutputText}
            </pre>
          ) : null}
          {!expandedCmdText && !expandedOutputText ? (
            <pre className="whitespace-pre-wrap break-words text-content/75">
              {expandedCommandBody}
            </pre>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PulseCodeMark({ className = "size-4" }: { className?: string }) {
  return <PulseCodeLogo variant="mark" className={`shrink-0 ${className}`} />;
}

/** MonoCode commands read like the other activity rows; failures expose their output. */
export function PulseCodeCallRow({
  block,
  call,
  onApproval,
}: {
  block: Block;
  call: PulseCodeToolCall;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
}) {
  const state = toolCallState(block);
  const [errorOpen, setErrorOpen] = useState(false);
  const stored = useToolDetail(block, errorOpen);
  const output =
    stored.detail?.trim() ||
    (stored.pending ? LOADING_OUTPUT : undefined) ||
    block.tool?.preview?.output?.trim();
  const hasError = state === "rejected" && (!!output || stored.omitted);
  const pendingApproval = needsApproval(block);
  const command = `pulsecode app ${call.action}`;
  const verb = pendingApproval
    ? "Run"
    : state === "pending"
      ? "Running"
      : "Ran";
  const summary = (
    <>
      <span
        className={`shrink-0 font-sans text-sm ${state === "rejected" ? "text-red-400" : "text-content/50"}`}
      >
        {verb}
      </span>
      <span
        className={`flex min-w-0 max-w-full items-center gap-1 rounded bg-content/6 px-1 font-mono text-[13px] ${state === "rejected" ? "text-red-400" : "text-content/70"}`}
        title={command}
      >
        <PulseCodeMark className="size-3.5" />
        <span className="min-w-0 truncate">{command}</span>
      </span>
      <ToolCallStatusIcon state={state} />
      {hasError ? (
        <ChevronRight
          className={`size-3.5 shrink-0 text-red-400/60 transition-transform ${errorOpen ? "rotate-90" : ""}`}
          strokeWidth={1.75}
        />
      ) : null}
    </>
  );
  return (
    <div data-monocode-tool-call={call.action} className="min-w-0">
      {hasError ? (
        <button
          type="button"
          aria-expanded={errorOpen}
          aria-label={`${errorOpen ? "Hide" : "Show"} error details for PulseCode: ${call.label}`}
          onClick={() => setErrorOpen((value) => !value)}
          className="flex w-full min-w-0 items-center gap-1.5 py-1 text-left"
        >
          {summary}
        </button>
      ) : (
        <div className="flex min-w-0 items-center gap-1.5 py-1">{summary}</div>
      )}
      {errorOpen && hasError ? (
        <pre className="min-w-0 whitespace-pre-wrap break-words py-1 pl-5 font-mono text-[12px] leading-5 text-red-400/80">
          {output}
        </pre>
      ) : null}
      {pendingApproval ? (
        <pre className="max-h-32 min-w-0 overflow-auto whitespace-pre-wrap break-all py-1 pl-5 font-mono text-[12px] leading-5 text-content/70">
          {call.command}
        </pre>
      ) : null}
      <ApprovalControls block={block} onApproval={onApproval} />
    </div>
  );
}

function ActivityToolIcon({
  state,
  live = false,
}: {
  state: ToolCallState;
  live?: boolean;
}) {
  if (state === "pending") {
    return (
      <CircleDashed
        className={`size-3.5 shrink-0 text-content/40 ${live ? "zen-tool-spin" : ""}`}
        strokeWidth={1.75}
      />
    );
  }

  return (
    <Minus className="size-3.5 shrink-0 text-content/50" strokeWidth={1.75} />
  );
}
