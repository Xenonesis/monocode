import { useMemo, useRef, useState } from "react";
import { PulseStarburst } from "../../../shared/ui/PulseStarburst";
import type { IslandAction, IslandSessionItem } from "../model/types";

type Props = {
  sessions: IslandSessionItem[];
  attentionCount: number;
  onDispatch: (action: IslandAction) => Promise<void>;
  onOpenBlocking: () => void;
  onOpenQuickPrompt: () => void;
  onCollapse: () => void;
  onFocusableChange: (focusable: boolean) => void;
};

const PHASE_LABEL: Record<Exclude<IslandSessionItem["phase"], "idle">, string> = {
  waiting_approval: "Approval",
  waiting_question: "Question",
  error: "Error",
  running: "Running",
  completed: "Done",
};

const PHASE_STYLE: Record<Exclude<IslandSessionItem["phase"], "idle">, string> = {
  waiting_approval: "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/30",
  waiting_question: "bg-sky-400/20 text-sky-200 ring-1 ring-sky-400/30",
  error: "bg-rose-400/20 text-rose-200 ring-1 ring-rose-400/30",
  running: "bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-400/30",
  completed: "bg-indigo-400/20 text-indigo-200 ring-1 ring-indigo-400/30",
};

export function HoverSessionList({
  sessions,
  attentionCount,
  onDispatch,
  onOpenBlocking,
  onOpenQuickPrompt,
  onCollapse,
  onFocusableChange,
}: Props) {
  const [query, setQuery] = useState("");
  const [onlyNeedsYou, setOnlyNeedsYou] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions.filter((s) => {
      if (
        onlyNeedsYou &&
        s.phase !== "waiting_approval" &&
        s.phase !== "waiting_question" &&
        s.phase !== "error"
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.projectName.toLowerCase().includes(q) ||
        s.harness.toLowerCase().includes(q) ||
        (s.activeToolLabel?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [onlyNeedsYou, query, sessions]);

  return (
    <div
      className="flex w-full min-w-[380px] max-w-[464px] flex-col gap-2.5 rounded-b-2xl border-x border-b border-white/14 bg-[#0e0e12] p-3 text-white shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
      onKeyDown={(e) => {
        if (e.key === "/" && document.activeElement !== inputRef.current) {
          e.preventDefault();
          onFocusableChange(true);
          inputRef.current?.focus();
        }
      }}
    >
      <div className="flex items-center gap-1.5">
        <span className="text-[12px] font-semibold text-white/95">
          Active Agents
        </span>
        {attentionCount > 0 ? (
          <button
            type="button"
            onClick={onOpenBlocking}
            className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200 ring-1 ring-amber-400/30 transition-colors hover:bg-amber-400/30 tabular-nums"
          >
            {attentionCount} waiting
          </button>
        ) : null}

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={onlyNeedsYou}
            onClick={() => setOnlyNeedsYou((prev) => !prev)}
            className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/35 ${
              onlyNeedsYou
                ? "border-amber-400/45 bg-amber-400/15 text-amber-200"
                : "border-white/10 bg-transparent text-white/65 hover:border-white/20 hover:text-white/90"
            }`}
          >
            Needs you
          </button>
          <button
            type="button"
            onClick={onOpenQuickPrompt}
            className="rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-white/22 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40"
            title="Quick Prompt"
          >
            + Prompt
          </button>
          <span className="mx-0.5 h-3.5 w-px bg-white/12" aria-hidden />
          <button
            type="button"
            onClick={onCollapse}
            className="flex size-6 items-center justify-center rounded-md text-[14px] leading-none text-white/60 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/35"
            aria-label="Collapse"
          >
            ×
          </button>
        </div>
      </div>

      <input
        ref={inputRef}
        type="text"
        value={query}
        onMouseDown={(e) => {
          const el = e.currentTarget;
          onFocusableChange(true);
          window.setTimeout(() => el.focus(), 40);
        }}
        onFocus={() => onFocusableChange(true)}
        onBlur={() => onFocusableChange(false)}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter sessions… (/)"
        aria-label="Filter sessions"
        className="w-full rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-[12px] text-white outline-none placeholder:text-white/45 transition-colors focus:border-white/35 focus:bg-white/7"
      />

      <div className="flex max-h-[300px] flex-col gap-1 overflow-auto pr-0.5">
        {filtered.length === 0 ? (
          <div className="py-6 text-center text-[12px] text-white/55">
            {onlyNeedsYou
              ? "Nothing waiting for you right now."
              : "No active agent sessions."}
          </div>
        ) : (
          filtered.map((session) => {
            const isIdle = session.phase === "idle";
            const isRunning = session.phase === "running";
            const secondaryParts = [
              session.projectName,
              session.activeToolLabel || session.harness,
            ].filter(Boolean);

            return (
              <button
                key={`${session.windowLabel ?? "main"}:${session.id}`}
                type="button"
                onClick={() => {
                  if (
                    session.source === "external" &&
                    session.externalSessionId
                  ) {
                    void onDispatch({
                      kind: "externalFocusTerminal",
                      externalSessionId: session.externalSessionId,
                      pid: session.terminalPid,
                      cwd: session.cwd,
                    });
                    return;
                  }
                  void onDispatch({
                    kind: "focusSession",
                    windowLabel: session.windowLabel,
                    sessionId: session.id,
                    tabId: session.tabId,
                    cwd: session.cwd,
                  });
                }}
                className="flex items-center gap-2.5 rounded-xl border border-transparent bg-white/4 px-2.5 py-2 text-left transition-colors hover:border-white/12 hover:bg-white/8 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/35"
              >
                <span className="flex size-5 shrink-0 items-center justify-center">
                  {session.mascotName ? (
                    <PulseStarburst
                      color={session.mascotColor ?? "#E07A4B"}
                      status={isRunning ? "working" : "idle"}
                      still={!isRunning}
                      className="size-4 shrink-0"
                    />
                  ) : (
                    <span
                      className={`size-2 shrink-0 rounded-full ${
                        session.phase === "error"
                          ? "bg-rose-400"
                          : session.phase === "waiting_approval"
                            ? "bg-amber-400"
                            : session.phase === "waiting_question"
                              ? "bg-sky-400"
                              : isRunning
                                ? "bg-emerald-400"
                                : "bg-white/35"
                      }`}
                      aria-hidden
                    />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium leading-snug text-white/92">
                    <span className={isIdle ? "text-white/80" : "text-white"}>
                      {session.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] leading-snug text-white/60">
                    <span className="truncate">
                      {secondaryParts.join(" · ")}
                    </span>
                    {session.source === "external" ? (
                      <span className="shrink-0 rounded border border-white/15 bg-white/8 px-1 py-px text-[9px] font-semibold tracking-wide text-white/75 uppercase">
                        CLI
                      </span>
                    ) : null}
                  </div>
                </div>

                {session.diffStats &&
                (session.diffStats.added > 0 ||
                  session.diffStats.removed > 0) ? (
                  <span className="flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums">
                    {session.diffStats.added > 0 ? (
                      <span className="text-emerald-400">
                        +{session.diffStats.added}
                      </span>
                    ) : null}
                    {session.diffStats.removed > 0 ? (
                      <span className="text-rose-400">
                        -{session.diffStats.removed}
                      </span>
                    ) : null}
                  </span>
                ) : null}

                {session.phase !== "idle" ? (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${PHASE_STYLE[session.phase]}`}
                  >
                    {PHASE_LABEL[session.phase]}
                  </span>
                ) : null}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
