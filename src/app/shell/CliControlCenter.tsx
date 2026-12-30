import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  getHarnessRuntimeSnapshot,
  killHarnessSessions,
  stopAllIdleHarnessSessions,
  stopHarnessSessions,
  subscribeHarnessRuntime,
  type HarnessRuntimeEntry,
} from "../../integrations/harness/core/registry";
import { HARNESS_TITLE } from "../../features/sessions/model/session";
import { HarnessIcon } from "../../features/sessions/ui/HarnessIcon";
import { Popover } from "../../shared/ui/Popover";
import { LAYER } from "../../shared/lib/layers";
import { Square, Zap } from "../../shared/ui/icons";

function formatUptime(startedAt: number | undefined, now: number): string | null {
  if (startedAt === undefined) return null;
  const secs = Math.max(0, Math.floor((now - startedAt) / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ${secs % 60}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

function summarizeEntries(entries: HarnessRuntimeEntry[]) {
  let active = 0;
  let warm = 0;
  for (const entry of entries) {
    active += entry.activeCount;
    warm += entry.idleCount;
  }
  return { active, warm };
}

export function CliControlCenter() {
  const snapshot = useSyncExternalStore(
    subscribeHarnessRuntime,
    getHarnessRuntimeSnapshot,
    getHarnessRuntimeSnapshot,
  );
  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const triggerRef = useRef<HTMLButtonElement>(null);

  const entries = useMemo(() => {
    const list = Object.values(snapshot).filter(
      (entry): entry is HarnessRuntimeEntry =>
        entry != null && (entry.activeCount > 0 || entry.idleCount > 0),
    );
    return list.sort((a, b) => {
      if (a.activeCount > 0 !== b.activeCount > 0) {
        return a.activeCount > 0 ? -1 : 1;
      }
      if (a.activeCount !== b.activeCount) return b.activeCount - a.activeCount;
      if (a.idleCount !== b.idleCount) return b.idleCount - a.idleCount;
      return HARNESS_TITLE[a.harness].localeCompare(HARNESS_TITLE[b.harness]);
    });
  }, [snapshot]);

  const { active: totalActive, warm: totalWarm } = useMemo(
    () => summarizeEntries(entries),
    [entries],
  );

  useEffect(() => {
    if (!open || totalActive === 0) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open, totalActive]);

  if (entries.length === 0 && !open) return null;

  const runAction = (key: string, action: () => Promise<unknown>) => {
    setBusyAction(key);
    void action().finally(() => {
      setBusyAction((current) => (current === key ? null : current));
    });
  };

  const pillLabel =
    totalActive > 0 ? `${totalActive} live` : `${totalWarm} warm`;
  const pillTitle = [
    totalActive > 0 ? `${totalActive} running` : null,
    totalWarm > 0 ? `${totalWarm} warm` : null,
    "Click to manage CLIs",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex items-center px-1">
      <button
        ref={triggerRef}
        type="button"
        data-tauri-drag-region="false"
        data-cli-control-trigger
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Live CLIs: ${pillLabel}`}
        title={pillTitle}
        onClick={() => setOpen((current) => !current)}
        className={`flex h-6 items-center gap-1.5 rounded-full border border-stroke/60 px-2 text-[11px] font-medium transition-colors ${
          totalActive > 0
            ? "bg-content/[0.06] text-content/90 hover:bg-content/[0.11]"
            : "bg-content/[0.03] text-content/60 hover:bg-content/[0.08] hover:text-content/85"
        }`}
      >
        <span
          aria-hidden="true"
          className={`size-1.5 rounded-full ${
            totalActive > 0 ? "bg-emerald-500" : "bg-content/45"
          }`}
        />
        <span className="tabular-nums">{pillLabel}</span>
      </button>

      {open ? (
        <Popover
          anchor={triggerRef}
          side="bottom"
          align="end"
          width={320}
          constrainHeight={false}
          layer={LAYER.popover}
          role="dialog"
          aria-label="Live CLI Control Center"
          onDismiss={() => setOpen(false)}
          data-cli-control-center
          className="overflow-hidden font-sans"
        >
          <div className="flex items-center justify-between gap-2 border-b border-stroke px-3 py-2">
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-content">
                Live CLIs
              </div>
              <div className="text-[11px] text-content/50">
                {entries.length === 0
                  ? "No active processes"
                  : [
                      totalActive > 0 ? `${totalActive} running` : null,
                      totalWarm > 0 ? `${totalWarm} warm` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
              </div>
            </div>
            {totalWarm > 0 ? (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction("clean-idle", () => stopAllIdleHarnessSessions())
                }
                className="shrink-0 rounded-md border border-stroke px-2 py-1 text-[11px] font-medium text-content/75 transition-colors hover:bg-content/[0.08] hover:text-content disabled:opacity-50"
              >
                Clean idle
              </button>
            ) : null}
          </div>

          <div className="max-h-72 overflow-y-auto p-1.5">
            {entries.length === 0 ? (
              <div className="px-2 py-4 text-center text-[12px] text-content/45">
                All CLI processes are stopped.
              </div>
            ) : (
              entries.map((entry) => {
                const isRunning = entry.activeCount > 0;
                const uptime = formatUptime(entry.earliestStartedAt, now);
                const meta = [
                  entry.activeCount > 0 ? `${entry.activeCount} running` : null,
                  entry.idleCount > 0 ? `${entry.idleCount} warm` : null,
                  isRunning && uptime ? uptime : null,
                  entry.pids.length > 0
                    ? `PID ${entry.pids.slice(0, 2).join(", ")}${
                        entry.pids.length > 2 ? ` +${entry.pids.length - 2}` : ""
                      }`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                const rowBusy =
                  busyAction === `stop:${entry.harness}` ||
                  busyAction === `kill:${entry.harness}` ||
                  busyAction === "clean-idle";
                return (
                  <div
                    key={entry.harness}
                    data-cli-row={entry.harness}
                    className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-content/[0.05]"
                  >
                    <span className="relative grid size-7 shrink-0 place-items-center rounded-md bg-content/[0.06]">
                      <HarnessIcon harness={entry.harness} className="size-4" />
                      <span
                        aria-hidden="true"
                        className={`absolute -right-0.5 -bottom-0.5 size-1.5 rounded-full ring-1 ring-surface ${
                          isRunning ? "bg-emerald-500" : "bg-content/45"
                        }`}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-content">
                        {HARNESS_TITLE[entry.harness]}
                      </div>
                      <div className="truncate text-[10.5px] text-content/50">
                        {meta}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={rowBusy}
                        title={`Stop ${HARNESS_TITLE[entry.harness]} (keeps resume state)`}
                        aria-label={`Stop ${HARNESS_TITLE[entry.harness]}`}
                        onClick={() =>
                          runAction(`stop:${entry.harness}`, () =>
                            stopHarnessSessions(entry.harness),
                          )
                        }
                        className="inline-flex size-6 items-center justify-center rounded-md text-content/65 hover:bg-content/[0.1] hover:text-content disabled:opacity-40"
                      >
                        <Square className="size-3" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        disabled={rowBusy}
                        title={`Force kill ${HARNESS_TITLE[entry.harness]} processes`}
                        aria-label={`Kill ${HARNESS_TITLE[entry.harness]}`}
                        onClick={() =>
                          runAction(`kill:${entry.harness}`, () =>
                            killHarnessSessions(entry.harness),
                          )
                        }
                        className="inline-flex size-6 items-center justify-center rounded-md text-red-400/80 hover:bg-red-500/15 hover:text-red-400 disabled:opacity-40"
                      >
                        <Zap className="size-3" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-stroke px-3 py-1.5 text-[10.5px] text-content/40">
            Right-click a provider icon in the model picker for quick Call, Stop,
            or Kill.
          </div>
        </Popover>
      ) : null}
    </div>
  );
}
