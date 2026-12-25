import { PulseAgentRailMascot } from "../../pulses/ui/MonoRailMascot";
import type {
  IslandSessionItem,
  IslandUsageSummary,
} from "../model/types";

type Props = {
  micro: boolean;
  primarySession: IslandSessionItem | null;
  activeCount: number;
  attentionCount: number;
  hasBlocking: boolean;
  hasError: boolean;
  usageSummary?: IslandUsageSummary;
  showQuota: boolean;
  onExpand: () => void;
  onOpenQuickPrompt?: () => void;
};

export function CollapsedPill({
  micro,
  primarySession,
  activeCount,
  attentionCount,
  hasBlocking,
  hasError,
  usageSummary,
  showQuota,
  onExpand,
  onOpenQuickPrompt,
}: Props) {
  const mascotStatus = hasBlocking
    ? "needs-you"
    : primarySession?.phase === "running"
      ? "working"
      : "idle";

  const statusColor = hasError
    ? "bg-rose-400"
    : hasBlocking
      ? "bg-amber-400"
      : primarySession?.phase === "running"
        ? "bg-emerald-400"
        : "bg-content/35";

  if (micro) {
    return (
      <button
        type="button"
        onClick={onExpand}
        className="group flex h-[28px] items-center gap-2 rounded-b-2xl border-x border-b border-white/10 bg-[#0d0d10]/92 px-3.5 text-[11px] font-medium text-white/80 shadow-[0_4px_12px_rgba(0,0,0,0.38)] backdrop-blur-xl transition-all duration-200 hover:bg-[#141418]/95 hover:text-white"
        aria-label="Open Agent Dynamic Island"
      >
        {primarySession?.mascotName ? (
          <PulseAgentRailMascot
            name={primarySession.mascotName}
            color={primarySession.mascotColor ?? "#7dd3fc"}
            status={mascotStatus}
            className="size-3.5 shrink-0"
          />
        ) : (
          <span
            className={`size-2 shrink-0 rounded-full ${statusColor}`}
            aria-hidden
          />
        )}
        <span className="truncate tracking-[0.01em] text-white/75">
          PulseCode
        </span>
        {attentionCount > 0 ? (
          <span className="rounded-full bg-amber-400/20 px-1.5 text-[10px] font-semibold text-amber-300">
            {attentionCount}
          </span>
        ) : null}
      </button>
    );
  }

  const label = primarySession
    ? hasBlocking
      ? `${primarySession.projectName} · Needs you`
      : primarySession.activeToolLabel
        ? `${primarySession.projectName} · ${primarySession.activeToolLabel}`
        : `${primarySession.projectName} · ${primarySession.title}`
    : "PulseCode · Idle";

  const diff = primarySession?.diffStats;
  const hasDiff = diff && (diff.added > 0 || diff.removed > 0);

  return (
    <div className="flex h-[36px] max-w-[428px] min-w-[248px] items-center gap-1 rounded-b-2xl border-x border-b border-white/12 bg-[#0d0d10]/94 pl-3.5 pr-1.5 text-[12px] text-white/90 shadow-[0_4px_14px_rgba(0,0,0,0.42)] backdrop-blur-xl transition-all duration-200 hover:border-white/20 hover:bg-[#131317]/96">
      <button
        type="button"
        onClick={onExpand}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        aria-label="Expand Agent Dynamic Island"
      >
        <span className="relative flex shrink-0 items-center">
          {primarySession?.mascotName ? (
            <PulseAgentRailMascot
              name={primarySession.mascotName}
              color={primarySession.mascotColor ?? "#7dd3fc"}
              status={mascotStatus}
              className="size-4 shrink-0"
            />
          ) : (
            <span
              className={`size-2 shrink-0 rounded-full ${statusColor} ${
                primarySession?.phase === "running"
                  ? "motion-safe:animate-pulse"
                  : ""
              }`}
              aria-hidden
            />
          )}
        </span>

        <span className="min-w-0 flex-1 truncate font-medium text-white/90">
          {label}
        </span>

        {hasDiff ? (
          <span className="flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums">
            {diff.added > 0 ? (
              <span className="text-emerald-400">+{diff.added}</span>
            ) : null}
            {diff.removed > 0 ? (
              <span className="text-rose-400">-{diff.removed}</span>
            ) : null}
          </span>
        ) : null}

        {activeCount > 1 ? (
          <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white/80 tabular-nums">
            {activeCount}
          </span>
        ) : null}

        {showQuota && usageSummary ? (
          <span
            className="flex shrink-0 items-center gap-1 rounded-full bg-white/8 px-1.5 py-0.5 font-mono text-[10px] text-white/75 tabular-nums"
            title={`${usageSummary.provider} ${usageSummary.label} quota`}
          >
            <span>{Math.round(usageSummary.usedPercent)}%</span>
          </span>
        ) : null}

        {attentionCount > 0 ? (
          <span
            className="size-2 shrink-0 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]"
            aria-hidden
          />
        ) : null}
      </button>

      {onOpenQuickPrompt ? (
        <button
          type="button"
          onClick={onOpenQuickPrompt}
          title="Quick Prompt"
          aria-label="Open Quick Prompt"
          className="flex size-6 shrink-0 items-center justify-center rounded-full text-[14px] leading-none text-white/60 transition-colors hover:bg-white/12 hover:text-white"
        >
          +
        </button>
      ) : null}
    </div>
  );
}
