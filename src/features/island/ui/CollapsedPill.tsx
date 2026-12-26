import { PulseStarburst } from "../../../shared/ui/PulseStarburst";
import type {
  IslandSessionItem,
  IslandUsageSummary,
} from "../model/types";

type Props = {
  micro: boolean;
  primarySession: IslandSessionItem | null;
  activeCount: number;
  attentionCount: number;
  hasRunning?: boolean;
  hasBlocking: boolean;
  hasError: boolean;
  usageSummary?: IslandUsageSummary;
  showQuota: boolean;
  reducedMotion?: boolean;
  onExpand: () => void;
  onOpenQuickPrompt?: () => void;
};

export function CollapsedPill({
  micro,
  primarySession,
  activeCount,
  attentionCount,
  hasRunning = false,
  hasBlocking,
  hasError,
  usageSummary,
  showQuota,
  reducedMotion = false,
  onExpand,
  onOpenQuickPrompt,
}: Props) {
  const isRunning = hasRunning || primarySession?.phase === "running";
  const starburstColor =
    primarySession?.mascotColor ??
    (hasError
      ? "#fb7185"
      : hasBlocking
        ? "#fbbf24"
        : isRunning
          ? "#E07A4B"
          : "rgba(255,255,255,0.72)");
  const starburstStatus = isRunning ? "working" : "idle";

  if (micro) {
    return (
      <button
        type="button"
        onClick={onExpand}
        className="group flex h-[28px] items-center gap-2 rounded-b-2xl border-x border-b border-white/12 bg-[#0d0d10] px-3.5 text-[11px] font-medium text-white/85 shadow-[0_4px_12px_rgba(0,0,0,0.4)] transition-colors duration-200 hover:bg-[#141418] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/35"
        aria-label="Open Agent Dynamic Island"
      >
        <PulseStarburst
          color={starburstColor}
          status={starburstStatus}
          still={reducedMotion || !isRunning}
          className="size-3.5 shrink-0"
        />
        <span className="truncate tracking-[0.01em] text-white/80">
          PulseCode
        </span>
        {attentionCount > 0 ? (
          <span className="rounded-full bg-amber-400/20 px-1.5 text-[10px] font-semibold text-amber-300 tabular-nums">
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
    : isRunning
      ? "PulseCode · Working"
      : "PulseCode · Idle";

  const diff = primarySession?.diffStats;
  const hasDiff = diff && (diff.added > 0 || diff.removed > 0);

  return (
    <div className="flex h-[36px] max-w-[428px] min-w-[248px] items-center gap-1 rounded-b-2xl border-x border-b border-white/14 bg-[#0d0d10] pl-3 pr-1.5 text-[12px] text-white/90 shadow-[0_6px_18px_rgba(0,0,0,0.45)] transition-colors duration-200 hover:border-white/22 hover:bg-[#131317]">
      <button
        type="button"
        onClick={onExpand}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left focus-visible:outline-none"
        aria-label="Expand Agent Dynamic Island"
      >
        <span className="flex size-5 shrink-0 items-center justify-center">
          <PulseStarburst
            color={starburstColor}
            status={starburstStatus}
            still={reducedMotion}
            className="size-4 shrink-0"
          />
        </span>

        <span className="min-w-0 flex-1 truncate font-medium text-white/92">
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
          <span className="shrink-0 rounded-full bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold text-white/85 tabular-nums">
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
            className="size-2 shrink-0 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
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
          className="flex size-6 shrink-0 items-center justify-center rounded-full text-[15px] leading-none text-white/65 transition-colors hover:bg-white/14 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/35"
        >
          +
        </button>
      ) : null}
    </div>
  );
}
