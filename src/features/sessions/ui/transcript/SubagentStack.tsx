import { ChevronRight, ExternalLink } from "../../../../shared/ui/icons";
import { useMemo, useState } from "react";
import { agentStepBlock, useToolDetail } from "../useToolDetail";
import { ProjectMascot } from "../../../projects/ui/ProjectMascot";
import { Shimmer } from "../../../../shared/ui/Shimmer";
import type { AgentStep, Block } from "../../model/session";
import { AgentMarkdown } from "../AgentMarkdown";
import { isFailedStatus, subagentBrief, subagentModelName, subagentName, subagentReport, toolCallState } from "../../model/transcriptActivity";
import type { ToolCallState } from "../../model/transcriptActivity";
import { ActivityPhases } from "./ActivityTrail";

/**
 * Every delegated run in the turn, one row each. The main transcript cycles —
 * work folds behind a line, prose replaces prose — and a subagent you are
 * watching must not move while that happens, so these rows are never part of a
 * fold and hold their place from the moment the agents start.
 *
 * A row is a mascot, a name, and what that agent is doing right now. Click it
 * and the agent's own trail opens underneath.
 */
export function SubagentStack({
  blocks,
  cwd,
  live = false,
  embedded = false,
  onOpenFile,
  onOpenDiff,
  onOpenSubagent,
}: {
  blocks: Block[];
  cwd?: string;
  live?: boolean;
  embedded?: boolean;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  onOpenSubagent?: (blockId: string) => void;
}) {
  return (
    <div className={`flex min-w-0 flex-col ${embedded ? "" : "px-4"}`}>
      {blocks.map((block) => (
        <SubagentRow
          key={block.id}
          block={block}
          cwd={cwd}
          live={live}
          onOpenFile={onOpenFile}
          onOpenDiff={onOpenDiff}
          onOpenSubagent={onOpenSubagent}
        />
      ))}
    </div>
  );
}

/**
 * One delegated run's row, stateful about being opened. A run that died opens
 * itself, so the provider's reason is not buried behind a face that looks like
 * every other finished one. A click takes the row over from there and it stays
 * where the reader puts it. The same row serves inside a settled turn's trail,
 * where the run sits as one step of the work it was spawned from.
 */
export function SubagentRow({
  block,
  cwd,
  live = false,
  onOpenFile,
  onOpenDiff,
  onOpenSubagent,
}: {
  block: Block;
  cwd?: string;
  live?: boolean;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  onOpenSubagent?: (blockId: string) => void;
}) {
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? toolCallState(block) === "rejected";
  return (
    <SubagentPanel
      block={block}
      cwd={cwd}
      live={live}
      open={open}
      onToggle={() => setOverride(!open)}
      onOpenFile={onOpenFile}
      onOpenDiff={onOpenDiff}
      onOpenTab={onOpenSubagent ? () => onOpenSubagent(block.id) : undefined}
    />
  );
}

/**
 * One delegated run: its name, what it is doing, and — once opened — the trail
 * it left, with the same tool rows, thinking and prose the main transcript
 * shows. While it runs the trail is a short window pinned to the newest step,
 * so a subagent doing hundreds of things cannot push the turn off the screen.
 */
function SubagentPanel({
  block,
  cwd,
  live = false,
  open,
  onToggle,
  onOpenFile,
  onOpenDiff,
  onOpenTab,
}: {
  block: Block;
  cwd?: string;
  live?: boolean;
  open: boolean;
  onToggle: () => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  onOpenTab?: () => void;
}) {
  const name = subagentName(block);
  const brief = subagentBrief(block);
  const model = subagentModelName(block);
  const state = toolCallState(block);
  const active = live && state === "pending";
  const steps = block.agentRun?.steps ?? [];
  // The run's trail as transcript blocks, so the panel groups it the way the
  // main transcript groups the agent's own work: what it said, then the calls
  // that line introduced, folding behind it once it moves on.
  const stepBlocks = useMemo(
    () => steps.map((step) => agentStepBlock(step, block.id)),
    [steps, block.id],
  );
  const status = subagentStatusLine(block, steps);
  const output = useToolDetail(block, open);
  const report = subagentReport(block, output.detail);
  const failed = state === "rejected";

  // The name takes the room it needs and gives the rest back: a provider that
  // names a run with its whole brief must not push the row off the pane.
  const label = (
    <span className="flex min-w-0 flex-1 items-baseline gap-2">
      {active ? (
        <Shimmer
          className="min-w-0 flex-1 truncate font-sans text-sm"
          duration={1.6}
        >
          {name}
        </Shimmer>
      ) : (
        <span
          className={`min-w-0 flex-1 truncate font-sans text-sm transition-colors duration-200 ${
            state === "rejected"
              ? "text-red-400"
              : "text-content/75 group-hover:text-content"
          }`}
        >
          {name}
        </span>
      )}
      {model || status ? (
        <span className="flex min-w-0 max-w-[55%] shrink-0 items-baseline gap-2 font-sans text-[12px] text-content/40">
          {model ? (
            <span className="truncate" title={`Model: ${model}`}>
              {model}
            </span>
          ) : null}
          {status ? <span className="shrink-0">{status}</span> : null}
        </span>
      ) : null}
    </span>
  );

  const openTabButton = onOpenTab ? (
    <button
      type="button"
      aria-label={`Open ${name} in tab`}
      title="Open tasks in new tab"
      onClick={(event) => {
        event.stopPropagation();
        onOpenTab();
      }}
      className="shrink-0 rounded p-0.5 text-content/45 opacity-75 transition-all hover:bg-content/10 hover:text-content hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-content/40"
    >
      <ExternalLink className="size-3" strokeWidth={1.75} />
    </button>
  ) : null;

  // A run that has not reported a step yet has nothing to open into. When tab
  // view is wired, clicking still opens its live tab; otherwise hold the slot.
  if (steps.length === 0 && !report && !output.omitted) {
    if (onOpenTab) {
      return (
        <button
          type="button"
          aria-label={`Open ${name} in tab`}
          title={`${brief} — Open tasks in new tab`}
          onClick={onOpenTab}
          className="group -mx-1.5 flex w-full min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors duration-200 hover:bg-content/8 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-content/40"
        >
          <SubagentMascot name={name} state={state} active={active} />
          {label}
          <ExternalLink
            className="size-3 shrink-0 text-content/45 opacity-75 transition-opacity group-hover:text-content/80 group-hover:opacity-100"
            strokeWidth={1.75}
          />
        </button>
      );
    }
    return (
      <div
        aria-label={`Subagent: ${name}`}
        title={brief}
        className="-mx-1.5 flex min-w-0 items-center gap-2 px-1.5 py-1"
      >
        <SubagentMascot name={name} state={state} active={active} />
        {label}
        <span className="size-3.5 shrink-0" />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col">
      <div
        // An open row keeps the wash it lit up under the cursor, so the panel
        // below reads as hanging off it rather than off the transcript.
        className={`group -mx-1.5 flex w-full min-w-0 items-center gap-1 rounded-md px-1.5 py-1 transition-colors duration-200 hover:bg-content/8 ${
          open ? "bg-content/8" : ""
        }`}
      >
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? `Hide ${name}'s work` : `Show ${name}'s work`}
          title={brief}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-content/40 rounded"
        >
          <SubagentMascot name={name} state={state} active={active} />
          {label}
          <ChevronRight
            className={`size-3.5 shrink-0 text-content/35 transition-transform duration-200 group-hover:text-content/60 ${
              open ? "rotate-90" : ""
            }`}
            strokeWidth={1.75}
          />
        </button>
        {openTabButton}
      </div>
      <div className="zen-phase-body" data-open={open}>
        {open ? (
          /*
           * No scroll window of its own. Each phase inside already keeps the
           * group the run is working in to a short pinned window; wrapping a
           * second window around them nests one 17.5rem scroller inside
           * another, and the inner one can never reach its own last row.
           */
          <div className="flex min-w-0 flex-col pb-1">
            <ActivityPhases
              blocks={stepBlocks}
              cwd={cwd}
              done={!active}
              padded={false}
              onOpenFile={onOpenFile}
              onOpenDiff={onOpenDiff}
            />
            {report ? (
              <div className="zen-phase-step py-1">
                {failed ? (
                  <pre className="min-w-0 whitespace-pre-wrap break-words font-mono text-[12px] leading-5 text-red-400/80">
                    {report}
                  </pre>
                ) : (
                  <AgentMarkdown
                    text={report}
                    cwd={cwd}
                    onOpenFile={onOpenFile}
                  />
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The pixel mascot standing in for a subagent, hopping while it works. The
 * sprite is hashed off the agent's name, so the same reviewer keeps the same
 * face across a session and two agents in a row are told apart at a glance.
 */
function SubagentMascot({
  name,
  state,
  active = false,
}: {
  name: string;
  state: ToolCallState;
  active?: boolean;
}) {
  // The slot keeps the row's 14px icon width; the sprite sits a size smaller
  // inside it so it weighs the same as the line icons around it.
  return (
    <span className="flex size-3.5 shrink-0 items-center justify-center">
      <ProjectMascot
        project={name}
        active={active}
        className={`size-3 shrink-0 ${
          state === "rejected"
            ? "text-red-400"
            : state === "pending"
              ? "text-content/70"
              : "text-content/45"
        }`}
      />
    </span>
  );
}

/** What a delegated run is up to: its newest step, or how much it got through. */
/**
 * A run is counted, never narrated. Echoing the call in flight put a second
 * scrolling command line on every row — the shimmer on the name already says
 * the agent is working, and the count says how far it has got.
 */
function subagentStatusLine(block: Block, steps: AgentStep[]): string {
  if (toolCallState(block) === "rejected") return "failed";
  const tools = steps.filter((step) => step.kind === "tool").length;
  if (tools === 0) return "";
  const count = tools === 1 ? "1 step" : `${tools} steps`;
  // A step that failed inside a run that went on to finish still has to say so
  // here, or the row reads clean until someone opens the trail.
  const failed = steps.filter(
    (step) => step.kind === "tool" && isFailedStatus(step.status),
  ).length;
  if (!failed) return count;
  return `${count}, ${failed === 1 ? "1 failed" : `${failed} failed`}`;
}

/** Whether the line that titled a group has more in it than the header shows. */
export function headlineHasMore(block?: Block): boolean {
  if (!block) return false;
  return block.role === "reasoning" || /\n\s*\n/.test(block.text.trim());
}
