import { useMemo, useRef, useState } from "react";
import { PulseAgentRailMascot } from "../../pulses/ui/MonoRailMascot";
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

const PHASE_LABEL: Record<IslandSessionItem["phase"], string> = {
  waiting_approval: "Approval",
  waiting_question: "Question",
  error: "Error",
  running: "Running",
  completed: "Done",
  idle: "Idle",
};

const PHASE_STYLE: Record<IslandSessionItem["phase"], string> = {
  waiting_approval: "bg-amber-400/20 text-amber-300",
  waiting_question: "bg-sky-400/20 text-sky-300",
  error: "bg-rose-400/20 text-rose-300",
  running: "bg-emerald-400/20 text-emerald-300",
  completed: "bg-indigo-400/20 text-indigo-300",
  idle: "bg-white/10 text-white/60",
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
      className="flex w-full max-w-[464px] flex-col gap-2 rounded-b-2xl border-x border-b border-white/14 bg-[#0e0e12] p-3 text-white shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
      onKeyDown={(e) => {
        if (e.key === "/" && document.activeElement !== inputRef.current) {
          e.preventDefault();
          onFocusableChange(true);
          inputRef.current?.focus();
        }
      }}
    >
      <div className="flex items-center gap-2">
        <span className="text-[12px] font-semibold text-white/90">
          Active Agents
        </span>
        {attentionCount > 0 ? (
          <button
            type="button"
            onClick={onOpenBlocking}
            className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-400/30"
          >
            {attentionCount} waiting
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setOnlyNeedsYou((prev) => !prev)}
          className={`ml-auto rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors ${
            onlyNeedsYou
              ? "bg-white/18 text-white"
              : "bg-white/6 text-white/65 hover:bg-white/12"
          }`}
        >
          Needs you
        </button>
        <button
          type="button"
          onClick={onOpenQuickPrompt}
          className="rounded-md bg-white/8 px-2 py-0.5 text-[10px] font-medium text-white/80 hover:bg-white/15 hover:text-white"
          title="Quick Prompt"
        >
          + Prompt
        </button>
        <button
          type="button"
          onClick={onCollapse}
          className="rounded-md px-1.5 py-0.5 text-[11px] text-white/55 hover:bg-white/10 hover:text-white"
          aria-label="Collapse"
        >
          ×
        </button>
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
        className="w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white outline-none placeholder:text-white/35 focus:border-white/30"
      />

      <div className="flex max-h-[300px] flex-col gap-1 overflow-auto pr-0.5">
        {filtered.length === 0 ? (
          <div className="py-5 text-center text-[11px] text-white/45">
            {onlyNeedsYou ? "Nothing waiting for you right now." : "No active agent sessions."}
          </div>
        ) : (
          filtered.map((session) => {
            const mascotStatus =
              session.phase === "waiting_approval" ||
              session.phase === "waiting_question"
                ? "needs-you"
                : session.phase === "running"
                  ? "working"
                  : "idle";
            return (
              <button
                key={`${session.windowLabel ?? "main"}:${session.id}`}
                type="button"
                onClick={() => {
                  if (session.source === "external" && session.externalSessionId) {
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
                className="flex items-center gap-2.5 rounded-xl border border-transparent bg-white/4 px-2.5 py-2 text-left transition-colors hover:border-white/10 hover:bg-white/9"
              >
                {session.mascotName ? (
                  <PulseAgentRailMascot
                    name={session.mascotName}
                    color={session.mascotColor ?? "#7dd3fc"}
                    status={mascotStatus}
                    className="size-4 shrink-0"
                  />
                ) : (
                  <span
                    className="size-2 shrink-0 rounded-full bg-white/35"
                    aria-hidden
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[12px] font-medium text-white/90">
                      {session.title}
                    </span>
                    {session.source === "external" ? (
                      <span className="shrink-0 rounded border border-white/15 bg-white/8 px-1 py-px text-[8px] font-semibold tracking-wide text-white/70 uppercase">
                        CLI
                      </span>
                    ) : null}
                    <span className="shrink-0 text-[10px] text-white/45">
                      {session.projectName}
                    </span>
                  </div>
                  <div className="truncate text-[10px] text-white/55">
                    {session.activeToolLabel || session.harness}
                  </div>
                </div>
                {session.diffStats &&
                (session.diffStats.added > 0 || session.diffStats.removed > 0) ? (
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
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${PHASE_STYLE[session.phase]}`}
                >
                  {PHASE_LABEL[session.phase]}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
