import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Group, Row } from "../../settings/ui/SettingsPrimitives";
import type { CliHookStatus, HookDoctorReport } from "../model/types";

export function ExternalCliHooksGroup() {
  const [report, setReport] = useState<HookDoctorReport | null>(null);
  const [busyCli, setBusyCli] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runDoctor = useCallback(async () => {
    setChecking(true);
    setError(null);
    try {
      const next = await invoke<HookDoctorReport>("agent_island_hook_doctor");
      setReport(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runDoctor();
  }, [runDoctor]);

  const toggleHook = async (cli: CliHookStatus) => {
    setBusyCli(cli.id);
    setError(null);
    try {
      const cmd = cli.installed
        ? "agent_island_uninstall_cli_hook"
        : "agent_island_install_cli_hook";
      const updated = await invoke<CliHookStatus>(cmd, { cli: cli.id });
      setReport((prev) =>
        prev
          ? {
              ...prev,
              clis: prev.clis.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyCli(null);
    }
  };

  const server = report?.server;

  return (
    <Group title="External CLI Hooks">
      <Row
        id="agent-island-hook-server"
        label="Local Hook Server"
        description={
          server
            ? server.running
              ? `Listening on ${server.transport.toUpperCase()} (${server.endpoint}) with bearer auth. Active external sessions: ${server.activeExternalSessions}.`
              : server.error || "Hook server is stopped."
            : "Checking local hook server status…"
        }
      >
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
              server?.running
                ? "bg-emerald-500/15 text-emerald-400"
                : "bg-surface text-content/60"
            }`}
          >
            {server?.running ? "Listening" : "Stopped"}
          </span>
          <button
            type="button"
            disabled={checking}
            onClick={() => void runDoctor()}
            className="rounded-lg border border-stroke bg-surface px-2.5 py-1 text-[11px] font-medium text-content hover:border-content/30 disabled:opacity-50"
          >
            {checking ? "Checking…" : "Run Hook Doctor"}
          </button>
        </div>
      </Row>

      {report?.wslInteropNote ? (
        <Row
          id="agent-island-hook-wsl"
          label="WSL2 Interop"
          description={report.wslInteropNote}
        >
          <span className="text-[11px] text-content/55">
            {report.bridgeAvailable ? "Bridge ready" : "Bridge missing"}
          </span>
        </Row>
      ) : null}

      {error ? (
        <Row id="agent-island-hook-error" label="Hook error" description={error}>
          <span className="text-[11px] text-rose-400">Action failed</span>
        </Row>
      ) : null}

      {(report?.clis ?? []).map((cli) => (
        <Row
          key={cli.id}
          id={`agent-island-hook-${cli.id}`}
          label={cli.name}
          description={`${cli.statusNote} Config: ${cli.configPath}`}
        >
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                cli.capabilities.supportsBlockingApprovals
                  ? "bg-amber-500/15 text-amber-300"
                  : "bg-surface text-content/60"
              }`}
            >
              {cli.capabilities.supportsBlockingApprovals
                ? "Blocking approvals"
                : "Live status only"}
            </span>
            <button
              type="button"
              disabled={busyCli === cli.id}
              onClick={() => void toggleHook(cli)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                cli.installed
                  ? "border-stroke bg-surface text-content/85 hover:border-rose-400/50 hover:text-rose-300"
                  : "border-accent/50 bg-accent/15 text-content hover:bg-accent/25"
              }`}
            >
              {busyCli === cli.id
                ? "Updating…"
                : cli.installed
                  ? "Uninstall Hook"
                  : "Install Hook"}
            </button>
          </div>
        </Row>
      ))}
    </Group>
  );
}
