import { ChevronRight } from "../../../../shared/ui/icons";
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { TerminalSpinner } from "../TerminalSpinner";
import { PixelMascot } from "../../../projects/ui/PixelMascot";
import { Shimmer } from "../../../../shared/ui/Shimmer";
import { PulseCodeLogo } from "../../../../shared/ui/PulseCodeLogo";
import { HARNESS_TITLE } from "../../model/session";
import type { Block, HarnessId, InterjectionMeta } from "../../model/session";
import { HarnessIcon } from "../HarnessIcon";
import { PulseAgentWorkTicker } from "../MonoWorkTicker";
import { pulseAgentWorkStatus } from "../../model/monoWorkStatus";
import { needsApproval } from "../../model/transcriptActivity";
import type { ActivityPhaseKind } from "../../model/transcriptActivity";
import { ActivityPhaseIcon, sameActivity } from "./ActivityTrail";
import type { ActivityPhasesProps } from "./ActivityTrail";
import { ToolCall } from "./ToolCall";
import type { Props } from "../AgentTranscript";

function splitWorkingFoldTitle(
  title: string,
): { head: string; tail: string } | null {
  const match = title.match(
    /^(.+?)\s+((?:worked|working)(?:\s+for\s+.+|…)?)$/i,
  );
  if (!match) return null;
  return { head: match[1], tail: match[2] };
}

/**
 * The line a turn's work folds behind: the agent's mark, and the clock —
 * ticking while the agent works, how long it took once it is done. Everything
 * the fold holds stays one click away, so the settled transcript reads as
 * prompt, answer, and a receipt for the work in between.
 */
export function WorkFoldLine({
  title,
  kind,
  harness,
  agentMascot,
  live = false,
  expandable,
  open,
  onToggle,
}: {
  title: ReactNode;
  kind: ActivityPhaseKind;
  harness?: HarnessId;
  agentMascot?: Props["agentMascot"];
  live?: boolean;
  expandable: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const icon = (
    <span className="relative flex size-3.5 shrink-0 items-center justify-center">
      {open ? (
        // Open, the chevron stays put: it is the way back, and hunting for it
        // under the cursor is no way to close what you opened.
        <ChevronRight
          className="size-3.5 rotate-90 text-content/45"
          strokeWidth={1.75}
        />
      ) : (
        <>
          {agentMascot ? (
            <PixelMascot
              name={agentMascot.mascot}
              color={agentMascot.color}
              status={live ? "working" : "idle"}
              still={!live}
              className={`size-3.5 shrink-0 ${expandable ? "group-hover:opacity-0" : ""}`}
            />
          ) : live ? (
            <PulseCodeLogo
              variant="loader"
              className={`size-3.5 shrink-0 ${expandable ? "group-hover:opacity-0" : ""}`}
            />
          ) : harness ? (
            <HarnessIcon
              harness={harness}
              className={`size-3.5 shrink-0 ${expandable ? "group-hover:opacity-0" : ""}`}
            />
          ) : (
            <ActivityPhaseIcon
              kind={kind}
              className={expandable ? "group-hover:opacity-0" : ""}
            />
          )}
          {expandable ? (
            <ChevronRight
              className="absolute size-3.5 text-content/45 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
              strokeWidth={1.75}
            />
          ) : null}
        </>
      )}
    </span>
  );
  // While the agent runs, the clock shimmers here rather than at the bottom,
  const workingParts =
    !live && typeof title === "string" ? splitWorkingFoldTitle(title) : null;
  // which is now bare.
  const label = live ? (
    title
  ) : workingParts ? (
    <span
      title={title as string}
      className="flex min-w-0 flex-1 items-baseline gap-1 font-sans text-sm text-content/50 transition-colors duration-200 group-hover:text-content/80"
    >
      <span className="min-w-0 truncate">{workingParts.head}</span>
      <span className="shrink-0 whitespace-nowrap">{workingParts.tail}</span>
    </span>
  ) : (
    <span className="min-w-0 flex-1 truncate font-sans text-sm text-content/50 transition-colors duration-200 group-hover:text-content/80">
      {title}
    </span>
  );
  // A settled Mono turn signs off in a pill, like the day separators.
  const content =
    agentMascot && !live ? (
      <PulseAgentSignaturePill>
        {icon}
        {label}
      </PulseAgentSignaturePill>
    ) : (
      <>
        {icon}
        {label}
      </>
    );
  const row = `flex w-full min-w-0 items-center gap-1.5 px-4 py-1 text-left${
    open ? " zen-fold-drop" : ""
  }`;

  if (!expandable) {
    return (
      <div
        className={`group ${row}`}
        role={live ? "status" : undefined}
        aria-live={live ? "polite" : undefined}
      >
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={open ? "Hide the work" : "Show the work"}
      aria-live={live ? "polite" : undefined}
      onClick={onToggle}
      className={`group ${row}`}
    >
      {content}
    </button>
  );
}

function PulseAgentSignaturePill({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 rounded-full bg-content/[0.07] py-0.5 pr-3 pl-2">
      {children}
    </span>
  );
}

/** The live ticker shares the identity line instead of adding a work row. */
export function PulseAgentTurnHeader({
  blocks,
  title,
  name,
  harness,
  agentMascot,
  active,
  live,
  waitingForAnswers,
  backgroundTasks,
  onShowWork,
  workExpanded,
  searchCurrent,
}: {
  blocks: Block[];
  title: ReactNode;
  name?: string;
  harness?: HarnessId;
  agentMascot?: Props["agentMascot"];
  active: boolean;
  live: boolean;
  waitingForAnswers: boolean;
  backgroundTasks?: string[];
  onShowWork?: () => void;
  workExpanded?: boolean;
  searchCurrent: boolean;
}) {
  const activity = useMemo(
    () => blocks.filter((block) => !block.internal && !block.draft),
    [blocks],
  );
  let status = useMemo(
    () => pulseAgentWorkStatus(activity, active),
    [activity, active],
  );
  if (active && waitingForAnswers && !activity.some(needsApproval)) {
    status = { ...status, key: "question", label: "Waiting for answers…" };
  } else if (active && backgroundTasks?.length && status.kind === "think") {
    status = {
      ...status,
      key: "background",
      label:
        backgroundTasks.length === 1
          ? "Waiting for background task…"
          : `Waiting for ${backgroundTasks.length} background tasks…`,
    };
  }
  const mark = agentMascot ? (
    <PixelMascot
      name={agentMascot.mascot}
      color={agentMascot.color}
      status={live ? "working" : "idle"}
      still={!live}
      className="size-3.5 shrink-0"
    />
  ) : harness ? (
    <HarnessIcon harness={harness} className="size-3.5 shrink-0" />
  ) : (
    <ActivityPhaseIcon kind={status.kind} />
  );
  const ticker = (
    <PulseAgentWorkTicker status={{ ...status, active: live }} showIcon={false} />
  );
  return (
    <div
      data-pulse-work
      data-transcript-search-item
      data-transcript-search-current={searchCurrent || undefined}
      className="flex min-w-0 items-center gap-1.5 px-4 py-1 font-sans text-sm text-content/50"
    >
      {active ? (
        <>
          {agentMascot ? (
            // The pill holds the Mono's signature from the first token on;
            // the ticker runs beside it.
            <>
              <span className="max-w-[45%] shrink-0">
                <PulseAgentSignaturePill>
                  {mark}
                  {name ? (
                    <span className="min-w-0 truncate font-medium text-content/80">
                      {name}
                    </span>
                  ) : null}
                </PulseAgentSignaturePill>
              </span>
              <span aria-hidden className="shrink-0 text-content/25">
                ·
              </span>
            </>
          ) : (
            <>
              {mark}
              {name ? (
                <>
                  <span className="max-w-[45%] truncate">{name}</span>
                  <span aria-hidden className="shrink-0 text-content/25">
                    ·
                  </span>
                </>
              ) : null}
            </>
          )}
          {onShowWork ? (
            <button
              type="button"
              title={workExpanded ? "Hide activity" : "Show activity"}
              aria-label={workExpanded ? "Hide activity" : "Show activity"}
              aria-expanded={!!workExpanded}
              onClick={onShowWork}
              className="min-w-0 flex-1 cursor-pointer text-left outline-none transition-opacity duration-150 hover:opacity-70 focus-visible:opacity-70"
            >
              {ticker}
            </button>
          ) : (
            <div className="min-w-0 flex-1">{ticker}</div>
          )}
        </>
      ) : agentMascot ? (
        <PulseAgentSignaturePill>
          {mark}
          <span className="min-w-0 truncate">{title}</span>
        </PulseAgentSignaturePill>
      ) : (
        <>
          {mark}
          <span className="min-w-0 truncate">{title}</span>
        </>
      )}
    </div>
  );
}

type PulseAgentWorkApprovalsProps = Pick<
  ActivityPhasesProps,
  "blocks" | "cwd" | "onApproval" | "onOpenFile" | "onOpenDiff"
>;

/** Pending approvals stay actionable while the rest of the work is hidden. */
export const PulseAgentWorkApprovals = memo(function PulseAgentWorkApprovals({
  blocks,
  cwd,
  onApproval,
  onOpenFile,
  onOpenDiff,
}: PulseAgentWorkApprovalsProps) {
  return (
    <div className="flex min-w-0 flex-col px-4">
      {blocks.filter(needsApproval).map((block) => (
        <ToolCall
          key={block.id}
          block={block}
          cwd={cwd}
          embedded
          onApproval={onApproval}
          onOpenFile={onOpenFile}
          onOpenDiff={onOpenDiff}
        />
      ))}
    </div>
  );
}, sameActivity);

export function HandoffDivider({ block }: { block: Block }) {
  const meta = block.handoff;
  if (!meta) return null;

  const preparing = meta.status === "preparing";
  const label = preparing ? "Preparing a handoff" : HARNESS_TITLE[meta.to];

  return (
    <div className="px-4 py-5">
      <div className="flex items-center gap-3">
        <div className="h-px min-w-4 flex-1 bg-content/12" />
        <div
          role="separator"
          aria-label={
            preparing
              ? `Preparing a handoff to ${HARNESS_TITLE[meta.to]}`
              : `Continued with ${label}`
          }
          className="flex max-w-[min(100%,20rem)] items-center gap-1.5 px-1.5 font-sans text-[12px] text-content/55"
        >
          {preparing ? (
            <>
              <TerminalSpinner className="inline-block w-3.5 shrink-0 select-none text-center text-[11px] leading-none text-content/45" />
              <Shimmer duration={1.4}>{label}</Shimmer>
            </>
          ) : (
            <>
              <HarnessIcon harness={meta.to} className="size-3.5 shrink-0" />
            </>
          )}
        </div>
        <div className="h-px min-w-4 flex-1 bg-content/12" />
      </div>
    </div>
  );
}

const INTERJECTION_LABELS: Record<string, string> = {
  advisor: "Advisor",
  "async-result": "Background job",
  custom: "Notice",
};

/** The label and severity chrome an interjection wears, wherever it sits. */
export function interjectionChrome(meta: InterjectionMeta): {
  label: string;
  severityText?: string;
  severityClass: string;
} {
  const label = INTERJECTION_LABELS[meta.customType] ?? meta.customType;
  const severityText =
    meta.severity === "blocker"
      ? "Blocker"
      : meta.severity === "concern"
        ? "Concern"
        : meta.severity === "nit"
          ? "Nit"
          : undefined;
  const severityClass =
    meta.severity === "blocker"
      ? "text-red-400"
      : meta.severity === "concern"
        ? "text-amber-400"
        : "text-content/55";
  return { label, severityText, severityClass };
}

/** Strips harness XML wrappers and prompt directives for display while leaving stored text untouched. */
export function interjectionDisplayText(meta: InterjectionMeta, text: string): string {
  if (meta.customType !== "async-result") return text;
  let body = text
    .replace(/\r\n/g, "\n")
    .trim()
    .replace(/^<system-notice>\s*/i, "")
    .replace(/\s*<\/system-notice>$/i, "")
    .trim();
  body = body
    .split("\n")
    .flatMap((line) => {
      if (/^Resume your work using the result below\.?$/i.test(line.trim())) {
        return [];
      }
      return [
        line.replace(/[ \t]+Resume your work using the result below\.?$/i, ""),
      ];
    })
    .join("\n")
    .trim()
    .replace(/^Background job\s+/i, "")
    .trim();
  return body || text;
}

/** The advisory body under an interjection, wherever the note is surfaced. */
export const INTERJECTION_BODY =
  "min-w-0 whitespace-pre-wrap break-words font-sans text-[12.5px] leading-5 text-content/70";

/** A mid-turn interjection, e.g. OMP advisor notes: a labeled boundary with
 * a collapsible advisory body below it. */
export function InterjectionDivider({ block }: { block: Block }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const textRef = useRef<HTMLPreElement>(null);

  const meta = block.interjection;
  const displayText = meta ? interjectionDisplayText(meta, block.text) : block.text;

  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || !displayText) {
      setOverflows(false);
      return;
    }
    const measure = () => {
      if (!expanded) {
        setOverflows(el.scrollHeight > el.clientHeight + 1);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [displayText, expanded]);

  if (!meta) return null;
  const { label, severityText, severityClass } = interjectionChrome(meta);
  return (
    <div className="px-4 py-4">
      <div className="flex items-center gap-3">
        <div className="h-px min-w-4 flex-1 bg-content/12" />
        <div
          role="separator"
          aria-label={`Interjection: ${label}`}
          className="flex items-center gap-2 px-1.5 font-sans text-[12px] text-content/55"
        >
          <span>{label}</span>
          {severityText ? (
            <span className={`text-[11px] ${severityClass}`}>
              {severityText}
            </span>
          ) : null}
        </div>
        <div className="h-px min-w-4 flex-1 bg-content/12" />
      </div>
      {displayText ? (
        <div className="mt-2 px-2">
          <pre
            ref={textRef}
            className={`${INTERJECTION_BODY} ${expanded ? "" : "line-clamp-2"}`}
          >
            {displayText}
          </pre>
          {overflows ? (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
              className="mt-1 py-1 font-sans text-xs text-content/55 hover:text-content"
            >
              {expanded ? "Show less" : "Show more"}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
