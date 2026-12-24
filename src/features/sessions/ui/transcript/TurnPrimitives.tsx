import { Check, Copy, FilePlusCorner, ListBullet, Pencil, ChartBreakoutSquare } from "../../../../shared/ui/icons";
import { useEffect, useRef, useState } from "react";
import { HandoffButton, SecondOpinionButton } from "../SecondOpinionButton";
import { ThoughtLine } from "../../../../shared/ui/ThoughtLine";
import { Popover } from "../../../../shared/ui/Popover";
import { copyMessage } from "../../../../platform/tauri/clipboard";
import type { Attachment } from "../../model/session";
import { playCue } from "../../../settings/model/sounds";
import { Shimmer } from "../../../../shared/ui/Shimmer";
import type { Block, HarnessId, ModelTarget, TurnMetrics } from "../../model/session";
import { HarnessIcon } from "../HarnessIcon";
import { AgentMarkdown } from "../AgentMarkdown";
import { isThinkingBlock, toolCallLabel } from "../../model/transcriptActivity";
import { formatWorkingDuration, useElapsedFrom } from "./ToolCall";

/** "Today", "Yesterday" or the date, in bold, with the time beside it. */
export function dayStamp(at: number, now = Date.now()): [string, string] {
  const date = new Date(at);
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(today.getDate() - 1);
  const day =
    date.toDateString() === today.toDateString()
      ? "Today"
      : date.toDateString() === yesterday.toDateString()
        ? "Yesterday"
        : new Intl.DateTimeFormat(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric",
            ...(date.getFullYear() === today.getFullYear()
              ? {}
              : { year: "numeric" }),
          }).format(at);
  return [day, formatClockTime(at)];
}

export function DaySeparator({ at }: { at: number }) {
  const [day, time] = dayStamp(at);
  return (
    <div
      role="separator"
      aria-label={`${day} ${time}`}
      data-day-separator
      className="flex items-center justify-center px-4 pb-3 pt-6 font-sans text-[12px]"
    >
      <span className="rounded-full bg-content/[0.07] px-3 py-1 leading-4">
        <span className="font-semibold text-content/75">{day}</span>{" "}
        <span className="text-content/45">{time}</span>
      </span>
    </div>
  );
}

function cleanThinkingStep(raw: string): string {
  const cleaned = raw
    .replace(/^#{1,6}\s+/, "")
    .replace(/^[-*•]\s+/, "")
    .replace(/^\d+\.\s+/, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
  if (cleaned.length <= 88) return cleaned;
  return `${cleaned.slice(0, 85).trimEnd()}…`;
}

export function extractDynamicThinking(
  blocks: readonly Block[] = [],
  cwd?: string,
  backgroundTasks?: readonly string[],
): { steps: string[]; reasoningMarkdown: string } {
  const steps: string[] = [];
  const seen = new Set<string>();
  const pushStep = (candidate: string) => {
    const step = cleanThinkingStep(candidate);
    if (!step || seen.has(step)) return;
    seen.add(step);
    steps.push(step);
  };

  const reasoningParts: string[] = [];
  for (const block of blocks) {
    if (isThinkingBlock(block)) {
      const trimmed = block.text.trim();
      if (!trimmed) continue;
      reasoningParts.push(trimmed);
      const lines = trimmed
        .split(/\r?\n+/)
        .map((line) => line.trim())
        .filter(Boolean);
      const structured = lines.filter(
        (line) =>
          /^#{1,6}\s+/.test(line) ||
          /^\*\*[^*]+\*\*/.test(line) ||
          /^[-*•]\s+/.test(line) ||
          /^\d+\.\s+/.test(line),
      );
      const sourceLines = structured.length > 0 ? structured : lines;
      for (const line of sourceLines) {
        pushStep(line);
        if (steps.length >= 8) break;
      }
    } else if (block.tool) {
      pushStep(toolCallLabel(block, cwd));
    }
    if (steps.length >= 8) break;
  }

  if (steps.length === 0 && backgroundTasks?.length) {
    for (const task of backgroundTasks) {
      pushStep(task);
      if (steps.length >= 4) break;
    }
  }

  return {
    steps,
    reasoningMarkdown: reasoningParts.join("\n\n"),
  };
}

/** Placeholder for private reasoning before the first assistant text arrives. */
export function InitialThinking({
  live,
  embedded = false,
  blocks = [],
  cwd,
  backgroundTasks,
  onOpenFile,
}: {
  live: boolean;
  embedded?: boolean;
  blocks?: readonly Block[];
  cwd?: string;
  backgroundTasks?: readonly string[];
  onOpenFile?: (path: string) => void;
}) {
  const [wasLive, setWasLive] = useState(live);
  useEffect(() => {
    if (live) setWasLive(true);
  }, [live]);

  const { steps, reasoningMarkdown } = extractDynamicThinking(
    blocks,
    cwd,
    backgroundTasks,
  );
  const hasLongBody =
    Boolean(reasoningMarkdown) &&
    (reasoningMarkdown.includes("\n") || reasoningMarkdown.length > 100);
  const hasDetails = steps.length > 0 || Boolean(reasoningMarkdown);
  const activeStep = steps[steps.length - 1];
  const liveLabel =
    activeStep && !hasLongBody && steps.length === 1 ? activeStep : "Thinking…";

  return (
    <div
      className={`min-w-0 pt-3 pb-1 font-sans text-content/70 ${embedded ? "" : "px-4"}`}
    >
      <ThoughtLine
        working={live}
        label={liveLabel}
        doneLabel="Thought for"
        glyph="pulsecode"
        steps={steps}
        collapsible={hasDetails}
        defaultOpen={hasDetails}
        collapseOnSettle
        showTimer={live || wasLive}
        fontSize={13.5}
        breathPeriod={1.6}
        breathDepth={0.4}
        settleDuration={350}
      >
        {hasLongBody ? (
          <AgentMarkdown
            className="agent-reasoning"
            text={reasoningMarkdown}
            cwd={cwd}
            onOpenFile={onOpenFile}
          />
        ) : null}
      </ThoughtLine>
    </div>
  );
}

/**
 * The clock on a turn's fold line: how long the agent has been at it, or what
 * it is waiting on. The band that sweeps the text is sized off this element,
 * so it shrinks to the words — stretched across the row, the sweep spends its
 * time on empty space and the line just sits there looking dim.
 */
export function LiveFoldTitle({
  startedAt,
  paused,
  waitingLabel,
  background,
  modelName,
}: {
  startedAt?: number;
  paused: boolean;
  waitingLabel?: string;
  background?: string[];
  modelName?: string;
}) {
  const elapsedMs = useElapsedFrom(startedAt, paused);
  // Yielding with a command still going is not the end of the turn. The clock
  // keeps running and the line says what it is waiting on.
  const text = paused
    ? (waitingLabel ?? "Waiting for approval")
    : background?.length
      ? `${formatWorkingDuration(elapsedMs, modelName)} · ${backgroundLabel(background)}`
      : formatWorkingDuration(elapsedMs, modelName);
  const shimmer = (
    <Shimmer className="min-w-0 truncate font-sans text-sm" duration={1}>
      {text}
    </Shimmer>
  );
  return background?.length ? (
    <span className="flex min-w-0" title={background.join("\n")}>
      {shimmer}
    </span>
  ) : (
    shimmer
  );
}

function backgroundLabel(tasks: string[]): string {
  return tasks.length === 1
    ? "running in background"
    : `${tasks.length} tasks running in background`;
}

/**
 * What a finished turn leaves under the answer: what you can do with it, and
 * when it landed. The clock lives on the fold line above, from the first token
 * to the last, so it is not repeated here.
 */
export function TurnDuration({
  elapsedMs,
  label: completionLabel,
  metrics,
  labelHidden = false,
  modelName,
  harness,
  completedAt,
  copyText: output,
  onSaveNote,
  onShowWork,
  workExpanded,
  fromHarness,
  fromModel,
  onSecondOpinion,
  onHandoff,
  revealOnHover = false,
}: {
  elapsedMs: number | null;
  label?: string;
  metrics?: TurnMetrics;
  /** True when the fold line above already keeps the time for this turn. */
  labelHidden?: boolean;
  modelName?: string;
  harness?: HarnessId;
  completedAt?: number;
  copyText?: string;
  onSaveNote?: (text: string) => void | Promise<void>;
  onShowWork?: () => void;
  workExpanded?: boolean;
  fromHarness?: HarnessId;
  /** The turn's own model, so a same-harness second opinion can hide it. */
  fromModel?: string;
  onSecondOpinion?: (target: ModelTarget) => void;
  onHandoff?: (target: ModelTarget) => void;
  /** Sit in the gap under the turn and show on hover, as a sent message's do. */
  revealOnHover?: boolean;
}) {
  const label =
    completionLabel ?? formatWorkingDuration(elapsedMs, modelName, true);
  const dot = (
    <span
      aria-hidden
      className="size-[3px] shrink-0 rounded-full bg-content/25"
    />
  );
  return (
    <div
      data-turn-actions
      aria-label={label}
      className={`flex w-full min-w-0 max-w-full items-center gap-2.5 overflow-hidden px-4 pt-1 pb-3 font-sans text-sm text-content/40${revealOnHover ? " turn-actions-hover" : ""}`}
    >
      <span className="flex shrink-0 items-center gap-1">
        {output ? (
          <>
            <CopyTurnButton text={output} />
            {onSaveNote ? (
              <SaveNoteButton text={output} onSave={onSaveNote} />
            ) : null}
          </>
        ) : (
          <Check className="size-3.5" strokeWidth={1.75} />
        )}
        {onShowWork ? (
          <button
            type="button"
            title={workExpanded ? "Hide activity" : "Show activity"}
            aria-label={workExpanded ? "Hide activity" : "Show activity"}
            aria-expanded={!!workExpanded}
            onClick={onShowWork}
            className={`rounded-md p-1 outline-none hover:bg-content/8 hover:text-content/70 focus-visible:ring-1 focus-visible:ring-accent ${workExpanded ? "bg-content/8 text-content/70" : "text-content/40"}`}
          >
            <ListBullet className="size-3.5" strokeWidth={1.75} />
          </button>
        ) : null}
        {fromHarness && onHandoff ? (
          <HandoffButton from={fromHarness} onPick={onHandoff} />
        ) : null}
        {fromHarness && onSecondOpinion ? (
          <SecondOpinionButton
            from={fromHarness}
            fromModel={fromModel}
            onPick={onSecondOpinion}
            includeCurrent
            excludeFromModel
          />
        ) : null}
        <TurnMetricsBadge metrics={metrics} elapsedMs={elapsedMs} />
      </span>
      {labelHidden ? null : (
        <span className="flex min-w-0 items-center gap-2.5">
          {dot}
          <span className="flex min-w-0 items-center gap-1.5">
            {harness ? (
              <HarnessIcon harness={harness} className="size-3.5 shrink-0" />
            ) : null}
            <span className="min-w-0 truncate" title={label}>
              {label}
            </span>
          </span>
        </span>
      )}
      {completedAt != null ? (
        <span className="flex shrink-0 items-center gap-2.5">
          {dot}
          <span className="shrink-0 text-content/35">
            {formatClockTime(completedAt)}
          </span>
        </span>
      ) : null}
    </div>
  );
}

function TurnMetricsBadge({
  metrics,
  elapsedMs,
}: {
  metrics?: TurnMetrics;
  elapsedMs: number | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  if (!metrics || !hasTurnMetrics(metrics)) return null;

  const outputRate =
    metrics.outputTokens != null && elapsedMs != null && elapsedMs > 0
      ? metrics.outputTokens / (elapsedMs / 1000)
      : undefined;
  const headline =
    [
      metrics.cacheHitPercent != null
        ? `Cache hit ${Math.round(metrics.cacheHitPercent)}%`
        : null,
      outputRate != null
        ? `Output ${formatMetricCount(outputRate)} tok/s`
        : null,
    ]
      .filter(Boolean)
      .join(" · ") || "Turn tokens";
  const detail = [
    metrics.inputTokens != null
      ? `${formatMetricCount(metrics.inputTokens)} input`
      : null,
    metrics.outputTokens != null
      ? `${formatMetricCount(metrics.outputTokens)} output`
      : null,
    metrics.cacheReadTokens != null
      ? `${formatMetricCount(metrics.cacheReadTokens)} cached`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const label = [headline, detail].filter(Boolean).join(". ");

  return (
    <div
      ref={root}
      className="relative shrink-0 ml-[3px]"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
    >
      <span
        role="img"
        tabIndex={0}
        aria-label={`Turn metrics: ${label}`}
        title="Turn metrics"
        className="grid rounded-md p-1 text-content/40 outline-none hover:bg-content/8 hover:text-content/70 focus-visible:ring-1 focus-visible:ring-accent"
      >
        <ChartBreakoutSquare className="size-3.5" strokeWidth={1.75} />
      </span>
      {hovered ? (
        <Popover
          anchor={root}
          side="top"
          align="start"
          className="pointer-events-none w-max px-2.5 py-1.5"
        >
          <div className="text-[12px] leading-4 text-content">{headline}</div>
          {detail ? (
            <div className="text-[11px] leading-4 text-content/50">
              {detail}
            </div>
          ) : null}
        </Popover>
      ) : null}
    </div>
  );
}

function hasTurnMetrics(metrics: TurnMetrics): boolean {
  return (
    metrics.cacheHitPercent != null ||
    (metrics.inputTokens ?? 0) > 0 ||
    (metrics.outputTokens ?? 0) > 0 ||
    (metrics.cacheReadTokens ?? 0) > 0 ||
    (metrics.cacheWriteTokens ?? 0) > 0
  );
}

function formatMetricCount(value: number): string {
  return new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: value >= 1000 ? 1 : 0,
  }).format(Math.max(0, Math.round(value)));
}

/** Wall-clock stamp for a finished turn, in the reader's own locale. */
export function formatClockTime(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function CopyTurnButton({
  text,
  attachments,
  label = "Copy response",
}: {
  text: string;
  attachments?: Attachment[];
  label?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    setCopied(false);
    setError(null);
    return () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    };
  }, [text, attachments]);

  return (
    <>
      <button
        type="button"
        disabled={pending}
        title={copied ? "Copied" : label}
        aria-label={copied ? "Copied" : label}
        className="-ml-1 rounded-md p-1 text-content/40 hover:bg-content/8 hover:text-content/70"
        onClick={(event) => {
          event.stopPropagation();
          setError(null);
          setCopied(false);
          setPending(true);
          playCue("copy");
          void copyMessage(text, attachments).then(
            () => {
              setPending(false);
              setCopied(true);
              if (timer.current != null) window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => setCopied(false), 2000);
            },
            (error: unknown) => {
              setPending(false);
              setError(error instanceof Error ? error.message : String(error));
            },
          );
        }}
      >
        {copied ? (
          <Check className="size-3.5" strokeWidth={1.75} />
        ) : (
          <Copy className="size-3.5" strokeWidth={1.75} />
        )}
      </button>
      {error && (
        <span role="alert" className="max-w-xs text-xs text-content/70">
          Copy failed. {error}
        </span>
      )}
    </>
  );
}

export function SaveNoteButton({
  text,
  onSave,
}: {
  text: string;
  onSave: (text: string) => void | Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    setSaved(false);
    setError(null);
    return () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    };
  }, [text]);

  return (
    <>
      <button
        type="button"
        disabled={pending}
        title={saved ? "Saved to Notes" : "Save as note"}
        aria-label={saved ? "Saved to Notes" : "Save as note"}
        className="rounded-md p-1 text-content/40 hover:bg-content/8 hover:text-content/70"
        onClick={async () => {
          setError(null);
          setSaved(false);
          setPending(true);
          try {
            await onSave(text);
            playCue("copy");
            setSaved(true);
            if (timer.current != null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setSaved(false), 2000);
          } catch (error) {
            setError(error instanceof Error ? error.message : String(error));
          } finally {
            setPending(false);
          }
        }}
      >
        {saved ? (
          <Check className="size-3.5" strokeWidth={1.75} />
        ) : (
          <FilePlusCorner className="size-3.5" strokeWidth={1.75} />
        )}
      </button>
      {error && (
        <span role="alert" className="max-w-xs text-xs text-content/70">
          Could not save note. {error}
        </span>
      )}
    </>
  );
}

export function EditLastTurnButton({
  onEdit,
  editing = false,
}: {
  onEdit: () => void;
  editing?: boolean;
}) {
  const label = editing ? "Cancel edit" : "Edit and resend";
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={editing}
      onClick={(event) => {
        event.stopPropagation();
        onEdit();
      }}
      className={`rounded-md p-1 transition-[background-color,color] duration-150 focus-visible:ring-1 focus-visible:ring-accent ${
        editing
          ? "edit-last-turn-button"
          : "text-content/40 hover:bg-content/8 hover:text-content/70"
      }`}
    >
      <Pencil className="size-3.5" strokeWidth={1.75} />
    </button>
  );
}

/**
 * A Mono's emoji answer, on the corner of the message it answers. The top
 * left keeps it clear of the hover actions below.
 */
export function PulseAgentReactionBadge({ emoji, live }: { emoji: string; live: boolean }) {
  return (
    <span
      role="img"
      aria-label={`Reacted ${emoji}`}
      data-pulse-reaction={emoji}
      className={`${live ? "pulse-reaction-in " : ""}pulse-reaction-badge absolute -top-2.5 -left-2.5 z-[1] grid h-[22px] place-items-center rounded-[8px] px-[7px] font-sans text-[11px] leading-none`}
    >
      {emoji}
    </span>
  );
}
