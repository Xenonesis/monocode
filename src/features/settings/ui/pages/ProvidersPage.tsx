import { ask } from "@tauri-apps/plugin-dialog";
import { ExternalLink, FolderOpen, Globe, Loader, Pencil, Plus, RefreshCw, Trash2 } from "../../../../shared/ui/icons";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent, ReactNode } from "react";
import { HarnessIcon } from "../../../sessions/ui/HarnessIcon";
import { Popover } from "../../../../shared/ui/Popover";
import { SecondaryButton } from "../../../../shared/ui/SecondaryButton";
import { loadProviderLaunchArgs, parseLaunchArgs, saveProviderLaunchArgs } from "../../../providers/model/providerLaunchArgs";
import { getHarnessAvailabilitySnapshot, harnessUnavailableHint, isHarnessAvailable, probeHarnessAvailability, subscribeHarnessAvailability } from "../../../../integrations/harness/core/availability";
import { inspectHarnessBinary } from "../../../../integrations/harness/core/child";
import type { HarnessBinaryInspection } from "../../../../integrations/harness/core/child";
import { loadProviderBinaryPath, providerBinaryPathChangePending, saveProviderBinaryPath } from "../../../providers/model/providerBinaryPaths";
import type { ConfigurableBinaryProvider } from "../../../providers/model/providerBinaryPaths";
import { compareSemver, MINIMUM_OPENCODE_VERSION, parseOpenCodeVersion } from "../../../../integrations/harness/providers/opencode/opencodeProtocol";
import { enforceHarnessIdleLimit, refreshHarnessCatalogs } from "../../../../integrations/harness/core/registry";
import { loginHarness } from "../../../../integrations/harness/core/auth";
import { defaultModelId, firstEnabledHarness, getModelSnapshot, hasLiveCatalog, loadDefaultModels, loadHiddenPickerProviders, loadLastModelChoice, modelsFor, resolveModel, saveDefaultModel, saveLastModelChoice, savePickerProviderVisible, subscribeModels } from "../../../sessions/model/models";
import { pathKey, projectKey, projectName } from "../../../../shared/lib/paths";
import { revealPath } from "../../../../platform/tauri/fs";
import { looksLikeProject } from "../../../projects/model/recents";
import type { RecentProject } from "../../../projects/model/recents";
import { useCustomClis, addCustomCli, removeCustomCli, updateCustomCli, testCustomCliBinary } from "../../../providers/model/customClis";
import type { CustomCliProtocol } from "../../../providers/model/customClis";
import { HARNESSES, HARNESS_TITLE } from "../../../sessions/model/session";
import type { HarnessId } from "../../../sessions/model/session";
import { loadProjectProviderSettings, projectProvidersRevision, setProjectDefaultModel, setProjectDefaultProvider, setProjectProviderHidden, subscribeProjectProviders } from "../../../sessions/model/projectProviders";
import { newProviderAccount, providerAccounts, PROVIDER_ACCOUNT_PROVIDERS, removeProviderAccount, renameProviderAccount, saveProviderAccount, subscribeProviderAccounts, supportsAccountProfiles } from "../../../providers/model/providerAccounts";
import type { ProviderAccount, ProviderAccountProvider } from "../../../providers/model/providerAccounts";
import { removeProviderAccountCredentials } from "../../../providers/model/providerAccountCredentials";
import { identityKey, identityOrganizationTag, useProviderAccountIdentities } from "../../../providers/model/providerAccountIdentity";
import { ProviderAccountSubtitle } from "../../../providers/ui/ProviderAccountSubtitle";
import { saveMaskEmails, saveShowRemainingUsage, useMaskEmails, useShowRemainingUsage } from "../../model/displayPrefs";
import { accountStatus, accountUsageKey, useProviderAccountUsage } from "../../../providers/model/accountUsage";
import { clearCachedRateLimits } from "../../../providers/model/rateLimitsCache";
import { AccountStatusLabel, AccountUsageMeters, AccountUsageRefresh } from "../../../providers/ui/ProviderAccountUsage";
import { loadTabGroupColors, loadTabGroupCustomColors, loadTabGroupMascots, resolveTabGroupColor, resolveTabGroupLogo, resolveTabGroupMascot } from "../../../workspace/model/tabGroups";
import { useTabGroupLogos } from "../../../projects/hooks/useTabGroupLogos";
import { ProjectLogoIcon } from "../../../projects/ui/ProjectLogoIcon";
import { ProjectMascot } from "../../../projects/ui/ProjectMascot";
import { loadClaudeHooks, loadIdleAgentLimit, loadIdleAgentTimeoutMinutes, saveClaudeHooks, saveIdleAgentLimit, saveIdleAgentTimeoutMinutes, IDLE_AGENT_LIMITS, IDLE_AGENT_TIMEOUT_MINUTES } from "../../model/settings";
import type { IdleAgentLimit, IdleAgentTimeoutMinutes } from "../../model/settings";
import { AgentPolicySettings } from "../AgentPolicySettings";
import { AuditLog } from "../AuditLog";
import { Diagnostics } from "../Diagnostics";
import { LicenseSettings } from "../LicenseSettings";
import { Group, Row, Segmented, Select, Toggle } from "../SettingsPrimitives";

const GLOBAL_PROVIDER_SCOPE = "global";

function binaryInspectionError(
  provider: ConfigurableBinaryProvider,
  inspection: HarnessBinaryInspection,
): string | null {
  if (inspection.error) return inspection.error;
  if (
    provider === "codex" &&
    !/^codex-cli\s+\d+\.\d+\.\d+/.test(inspection.version ?? "")
  ) {
    return "Codex CLI returned an invalid version.";
  }
  if (provider === "opencode") {
    const version = parseOpenCodeVersion(inspection.version ?? "");
    if (!version) return "OpenCode CLI returned an invalid version.";
    if (compareSemver(version, MINIMUM_OPENCODE_VERSION) < 0) {
      return `OpenCode v${version} is too old. Upgrade to v${MINIMUM_OPENCODE_VERSION} or newer.`;
    }
  }
  return null;
}

function ProviderBinaryControl({
  provider,
}: {
  provider: ConfigurableBinaryProvider;
}) {
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const editInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(
    () => loadProviderBinaryPath(provider) ?? "",
  );
  const [overridden, setOverridden] = useState(() =>
    Boolean(loadProviderBinaryPath(provider)),
  );
  const [inspection, setInspection] = useState<
    HarnessBinaryInspection & { overridden: boolean }
  >();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [launchArgsDraft, setLaunchArgsDraft] = useState(() =>
    loadProviderLaunchArgs(provider),
  );
  const [savedLaunchArgs, setSavedLaunchArgs] = useState(() =>
    loadProviderLaunchArgs(provider),
  );
  const [launchArgsError, setLaunchArgsError] = useState<string | null>(null);
  const [launchArgsSaved, setLaunchArgsSaved] = useState(false);

  const saveLaunchArgs = (nextRaw: string) => {
    const trimmed = nextRaw.trim();
    if (trimmed) {
      const parsed = parseLaunchArgs(trimmed);
      if (parsed.error) {
        setLaunchArgsError(parsed.error);
        setLaunchArgsSaved(false);
        return;
      }
    }
    setLaunchArgsError(null);
    if (!saveProviderLaunchArgs(provider, trimmed)) {
      setLaunchArgsError("Could not save launch arguments.");
      setLaunchArgsSaved(false);
      return;
    }
    setLaunchArgsDraft(trimmed);
    setSavedLaunchArgs(trimmed);
    setLaunchArgsSaved(true);
  };

  const inspect = useCallback(
    async (binaryPath?: string | null) => {
      setWorking(true);
      setInspection(undefined);
      setError(null);
      setRevealError(null);
      try {
        const next = await inspectHarnessBinary(provider, binaryPath);
        setInspection({
          ...next,
          overridden: Boolean(binaryPath?.trim()),
        });
        setError(binaryInspectionError(provider, next));
        return next;
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        setError(message);
        return null;
      } finally {
        setWorking(false);
      }
    },
    [provider],
  );

  useEffect(() => {
    if (editing) editInput.current?.focus();
  }, [editing]);

  const dismiss = (restoreFocus = false) => {
    setOpen(false);
    setEditing(false);
    if (restoreFocus) queueMicrotask(() => trigger.current?.focus());
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working) return;
    const value = draft.trim();
    if (!value) {
      await useAuto();
      return;
    }
    const next = await inspect(value);
    if (!next) return;
    const validationError = binaryInspectionError(provider, next);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!saveProviderBinaryPath(provider, value)) {
      setInspection(undefined);
      setError("Could not save the binary path.");
      return;
    }
    setOverridden(true);
    dismiss(true);
  };

  const useAuto = async () => {
    if (working) return;
    const next = await inspect(null);
    if (!next || binaryInspectionError(provider, next)) return;
    if (!saveProviderBinaryPath(provider, null)) {
      setInspection(undefined);
      setError("Could not save the binary path.");
      return;
    }
    setDraft("");
    setOverridden(false);
    dismiss(true);
  };

  const title = HARNESS_TITLE[provider];
  const restartRequired = providerBinaryPathChangePending(provider);

  return (
    <span ref={root} className="inline-flex align-middle">
      <button
        ref={trigger}
        type="button"
        aria-label={
          restartRequired
            ? `Show ${title} CLI details, restart required`
            : `Show ${title} CLI details`
        }
        aria-expanded={open}
        aria-controls={`${provider}-binary-popover`}
        aria-haspopup="dialog"
        title={`${title} CLI path${restartRequired ? " — restart required" : ""}`}
        onClick={() => {
          if (!open && !inspection && !working && !error) {
            void inspect(loadProviderBinaryPath(provider));
          }
          setOpen((value) => !value);
          setEditing(false);
        }}
        className={`grid size-6 place-items-center rounded hover:bg-content/10 focus-visible:outline-2 focus-visible:outline-accent ${
          restartRequired
            ? "text-amber-300"
            : "text-content/35 hover:text-content"
        }`}
      >
        <FolderOpen className="size-3.5" strokeWidth={1.75} />
      </button>
      {open ? (
        <Popover
          id={`${provider}-binary-popover`}
          role="dialog"
          aria-label={`${title} CLI details`}
          aria-busy={working}
          tabIndex={-1}
          anchor={root}
          side="bottom"
          align="start"
          width={440}
          className="p-3"
          autoFocus
          onKeyDown={(event) => {
            if (event.key !== "Tab") return;
            const focusable = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
              ),
            );
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (!first || !last) return;
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first.focus();
            }
          }}
          onDismiss={(reason) => dismiss(reason === "escape")}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] font-medium text-content">
              {title} CLI
            </span>
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] text-content/50">
                Global path
              </span>
              <span className="rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] text-content/50">
                {error
                  ? "Needs attention"
                  : restartRequired
                    ? "Restart required"
                    : overridden
                      ? "Configured"
                      : "Auto-detected"}
              </span>
            </div>
          </div>
          {editing ? (
            <form className="mt-2" onSubmit={submit}>
              <label
                htmlFor={`${provider}-binary-path`}
                className="text-[11px] text-content/50"
              >
                CLI path
              </label>
              <input
                id={`${provider}-binary-path`}
                ref={editInput}
                type="text"
                value={draft}
                placeholder={inspection?.path ?? "Auto-detected path"}
                disabled={working}
                autoFocus
                onChange={(event) => setDraft(event.target.value)}
                className="mt-1.5 h-8 w-full rounded-md border border-content/10 bg-content/[0.04] px-2 font-mono text-[11px] text-content outline-none placeholder:font-sans placeholder:text-content/35 focus:border-accent/45 disabled:opacity-50"
              />
              <p className="mt-1.5 text-[10px] text-content/40">
                Enter the absolute path to the CLI executable. Changes apply
                after restarting PulseCode.
              </p>
              {error ? (
                <span
                  role="alert"
                  className="mt-1.5 block text-[11px] text-red-400"
                >
                  {error}
                </span>
              ) : null}
              <div className="mt-3 flex justify-end gap-2">
                <SecondaryButton
                  disabled={working}
                  onClick={() => {
                    setDraft(loadProviderBinaryPath(provider) ?? "");
                    setEditing(false);
                    queueMicrotask(() => trigger.current?.focus());
                  }}
                >
                  Cancel
                </SecondaryButton>
                {overridden ? (
                  <SecondaryButton
                    disabled={working}
                    onClick={() => void useAuto()}
                  >
                    Use auto-detected path
                  </SecondaryButton>
                ) : null}
                <SecondaryButton type="submit" disabled={working}>
                  Save path
                </SecondaryButton>
              </div>
            </form>
          ) : (
            <>
              <div className="mt-2 rounded-md border border-content/10 bg-content/[0.03] px-2.5 py-2">
                <span className="block max-h-12 overflow-y-auto whitespace-pre-wrap break-all font-mono text-[10px] text-content/65">
                  {inspection?.path ??
                    (error
                      ? "CLI could not be resolved"
                      : "Checking the selected CLI…")}
                </span>
                <span className="mt-1 block max-h-10 overflow-y-auto whitespace-pre-wrap break-words text-[10px] text-content/40">
                  {inspection?.version ??
                    (error ? "Retry to check this CLI" : "Checking version…")}
                </span>
              </div>
              <div className="mt-2.5 border-t border-content/10 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`${provider}-launch-args`}
                    className="text-[11px] text-content/55"
                  >
                    Extra launch arguments
                  </label>
                  {launchArgsSaved ? (
                    <span className="text-[10px] text-emerald-400">Saved</span>
                  ) : null}
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <input
                    id={`${provider}-launch-args`}
                    type="text"
                    value={launchArgsDraft}
                    placeholder="e.g. --verbose --profile dev"
                    onChange={(event) => {
                      setLaunchArgsDraft(event.target.value);
                      setLaunchArgsError(null);
                      setLaunchArgsSaved(false);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        saveLaunchArgs(launchArgsDraft);
                      }
                    }}
                    className="h-7 min-w-0 flex-1 rounded-md border border-content/10 bg-content/[0.04] px-2 font-mono text-[11px] text-content outline-none placeholder:font-sans placeholder:text-content/35 focus:border-accent/45"
                  />
                  <SecondaryButton
                    disabled={launchArgsDraft.trim() === savedLaunchArgs}
                    onClick={() => saveLaunchArgs(launchArgsDraft)}
                  >
                    Save
                  </SecondaryButton>
                  {savedLaunchArgs ? (
                    <SecondaryButton
                      aria-label={`Clear ${title} launch arguments`}
                      onClick={() => saveLaunchArgs("")}
                    >
                      Clear
                    </SecondaryButton>
                  ) : null}
                </div>
                <p className="mt-1 text-[10px] text-content/40">
                  Appended when starting new {title} chat sessions.
                </p>
                {launchArgsError ? (
                  <span
                    role="alert"
                    className="mt-1 block text-[10px] text-red-400"
                  >
                    {launchArgsError}
                  </span>
                ) : null}
              </div>
              {error ? (
                <span
                  role="alert"
                  title={error}
                  className="mt-1.5 block max-h-20 overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-4 text-red-400"
                >
                  {error}
                </span>
              ) : null}
              {revealError ? (
                <span
                  role="alert"
                  className="mt-1.5 block max-h-20 overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-4 text-red-400"
                >
                  Could not open the CLI location: {revealError}
                </span>
              ) : null}
              <div className="mt-3 flex justify-end gap-2">
                {error ? (
                  <SecondaryButton
                    disabled={working}
                    aria-label={`Retry ${title} ${
                      overridden ? "configured path" : "auto-detect"
                    }`}
                    onClick={() =>
                      void inspect(overridden ? draft.trim() || null : null)
                    }
                  >
                    <RefreshCw className="size-3.5" strokeWidth={1.75} />
                    {overridden ? "Retry configured path" : "Retry auto-detect"}
                  </SecondaryButton>
                ) : null}
                <SecondaryButton
                  aria-label={`Open ${title} CLI location`}
                  disabled={!inspection}
                  onClick={() => {
                    if (inspection) {
                      void revealPath(inspection.path).catch((cause) => {
                        setRevealError(
                          cause instanceof Error
                            ? cause.message
                            : String(cause),
                        );
                      });
                    }
                  }}
                >
                  <ExternalLink className="size-3.5" strokeWidth={1.75} />
                  Open location
                </SecondaryButton>
                <SecondaryButton
                  aria-label={`Edit ${title} CLI path`}
                  disabled={working}
                  onClick={() => setEditing(true)}
                >
                  <Pencil className="size-3.5" strokeWidth={1.75} />
                  Edit path
                </SecondaryButton>
              </div>
            </>
          )}
        </Popover>
      ) : null}
    </span>
  );
}

export function ProvidersPage({
  cwd,
  recents,
}: {
  cwd?: string;
  recents?: RecentProject[];
}) {
  useSyncExternalStore(subscribeModels, getModelSnapshot, getModelSnapshot);
  useSyncExternalStore(
    subscribeHarnessAvailability,
    getHarnessAvailabilitySnapshot,
    getHarnessAvailabilitySnapshot,
  );
  const providersRevision = useSyncExternalStore(
    subscribeProjectProviders,
    projectProvidersRevision,
    projectProvidersRevision,
  );
  void providersRevision;
  const [choice, setChoice] = useState(loadLastModelChoice);
  const [defaultModels, setDefaultModels] = useState(loadDefaultModels);
  const [claudeHooks, setClaudeHooks] = useState(loadClaudeHooks);
  const [idleAgentLimit, setIdleAgentLimit] =
    useState<IdleAgentLimit>(loadIdleAgentLimit);
  const [idleAgentTimeout, setIdleAgentTimeout] =
    useState<IdleAgentTimeoutMinutes>(loadIdleAgentTimeoutMinutes);
  const [scope, setScope] = useState<string>(GLOBAL_PROVIDER_SCOPE);
  const [hiddenGlobally, setHiddenGlobally] = useState(
    loadHiddenPickerProviders,
  );

  const customClis = useCustomClis();
  const [addingCustomCli, setAddingCustomCli] = useState(false);
  const [editingCustomCliId, setEditingCustomCliId] = useState<string | null>(
    null,
  );
  const [customRowTestById, setCustomRowTestById] = useState<
    Record<string, string>
  >({});
  const [customName, setCustomName] = useState("");
  const [customCommand, setCustomCommand] = useState("");
  const [customArgs, setCustomArgs] = useState("--acp");
  const [customProtocol, setCustomProtocol] = useState<CustomCliProtocol>("acp");
  const [customModels, setCustomModels] = useState("");
  const [customTestStatus, setCustomTestStatus] = useState<string | null>(null);

  const resetCustomForm = useCallback(() => {
    setAddingCustomCli(false);
    setEditingCustomCliId(null);
    setCustomName("");
    setCustomCommand("");
    setCustomArgs("--acp");
    setCustomProtocol("acp");
    setCustomModels("");
    setCustomTestStatus(null);
  }, []);

  const scopeOptions = useMemo(() => {
    const options: { value: string; label: string; icon?: ReactNode }[] = [
      {
        value: GLOBAL_PROVIDER_SCOPE,
        label: "Global",
        icon: (
          <Globe
            className="size-3.5 shrink-0 text-content/60"
            strokeWidth={1.75}
          />
        ),
      },
    ];
    const seen = new Set<string>();
    for (const path of [cwd, ...(recents ?? []).map((entry) => entry.path)]) {
      if (!path || !looksLikeProject(path)) continue;
      const key = pathKey(path);
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        value: path,
        label: projectName(path),
        icon: <ProjectScopeIcon path={path} />,
      });
    }
    return options;
  }, [cwd, recents]);

  const project = scope === GLOBAL_PROVIDER_SCOPE ? null : scope;
  const projectSettings = project ? loadProjectProviderSettings(project) : {};
  // A project without overrides inherits the global default provider, the same
  // way `defaultSessionChoice` resolves it for new conversations.
  const effectiveDefaultHarness = project
    ? firstEnabledHarness(
        project,
        projectSettings.defaultHarness ?? choice?.harness ?? "cursor",
      )
    : (choice?.harness ?? null);

  useEffect(() => {
    void probeHarnessAvailability();
  }, []);

  useEffect(() => {
    if (!scopeOptions.some((option) => option.value === scope)) {
      setScope(GLOBAL_PROVIDER_SCOPE);
    }
  }, [scope, scopeOptions]);

  const onClaudeHooks = (next: boolean) => {
    saveClaudeHooks(next);
    setClaudeHooks(next);
  };

  const onIdleAgentLimit = (next: string) => {
    const limit = Number(next) as IdleAgentLimit;
    saveIdleAgentLimit(limit);
    setIdleAgentLimit(limit);
    // A lower limit takes effect now, not at the next finished turn.
    enforceHarnessIdleLimit();
  };

  const onIdleAgentTimeout = (next: string) => {
    const minutes = Number(next) as IdleAgentTimeoutMinutes;
    saveIdleAgentTimeoutMinutes(minutes);
    setIdleAgentTimeout(minutes);
  };

  const onModelChange = (harness: HarnessId, model: string) => {
    if (project) {
      setProjectDefaultModel(project, harness, model);
      return;
    }
    saveDefaultModel(harness, model);
    setDefaultModels((prev) => ({ ...prev, [harness]: model }));
    if (choice?.harness === harness) {
      saveLastModelChoice(harness, model);
      setChoice({ harness, model });
    }
  };

  const onDefault = (harness: HarnessId, model: string) => {
    if (project) {
      setProjectDefaultProvider(project, harness, model);
      return;
    }
    saveLastModelChoice(harness, model);
    setDefaultModels((prev) => ({ ...prev, [harness]: model }));
    setChoice({ harness, model });
  };

  const onPickerVisible = (harness: HarnessId, visible: boolean) => {
    if (project) {
      setProjectProviderHidden(project, harness, !visible);
      return;
    }
    savePickerProviderVisible(harness, visible);
    setHiddenGlobally((prev) =>
      visible
        ? prev.filter((id) => id !== harness)
        : [...new Set([...prev, harness])],
    );
  };

  return (
    <>
      <ProviderAccountsSettings />

      <UsageDisplaySettings />

      <Group
        id="agent-clis"
        title="Agent CLIs"
        action={
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <SecondaryButton
              onClick={() => {
                if (addingCustomCli) {
                  resetCustomForm();
                } else {
                  resetCustomForm();
                  setAddingCustomCli(true);
                }
              }}
            >
              {addingCustomCli ? "Cancel" : "+ Add Custom CLI"}
            </SecondaryButton>
            <Select
              label="Provider defaults scope"
              value={scope}
              options={scopeOptions}
              onChange={setScope}
            />
          </div>
        }
        description={
          project
            ? `These defaults apply to ${projectName(project)} only. A provider with Show in picker off is also kept out of new conversations started in this project. CLI paths remain global for PulseCode.`
            : "A provider is listed as installed once its CLI is found on your PATH. Uninstalled CLIs stay listed but are left out of the model picker, as are installed ones with Show in picker off. The model beside a provider is what its new conversations start with; Use by default picks the provider itself. CLI paths are global for PulseCode and apply to every project."
        }
      >
        {HARNESSES.map((harness) => {
          const inPicker = project
            ? !(projectSettings.hidden ?? []).includes(harness) &&
              !hiddenGlobally.includes(harness)
            : !hiddenGlobally.includes(harness);
          // A globally hidden provider stays out of every project's picker, so
          // the project toggle is shown locked rather than appearing to work.
          const pickerLocked =
            project != null && hiddenGlobally.includes(harness);
          const selectedModel = project
            ? (projectSettings.models?.[harness] ??
              (projectSettings.defaultHarness === harness
                ? projectSettings.defaultModel
                : undefined) ??
              defaultModels[harness] ??
              (choice?.harness === harness
                ? choice.model
                : defaultModelId(harness)))
            : (defaultModels[harness] ??
              (choice?.harness === harness
                ? choice.model
                : defaultModelId(harness)));
          const isDefault = project
            ? effectiveDefaultHarness === harness
            : choice?.harness === harness;
          return (
            <ProviderRow
              key={harness}
              harness={harness}
              selectedModel={selectedModel}
              isDefault={isDefault}
              inPicker={inPicker}
              pickerLocked={pickerLocked}
              onDefault={onDefault}
              onModelChange={onModelChange}
              onPickerVisible={(visible) => onPickerVisible(harness, visible)}
            />
          );
        })}

        {addingCustomCli && (
          <div className="border-b border-content/5 bg-content/[0.02] px-4 py-3.5 flex flex-col gap-2.5">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Display Name (e.g. My Agent)"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                className="h-8 w-full rounded-md border border-content/10 bg-content/[0.04] px-2.5 text-[12px] text-content outline-none placeholder:text-content/35 focus:border-accent/45"
              />
              <input
                type="text"
                placeholder="Command / Binary (e.g. my-agent)"
                value={customCommand}
                onChange={(e) => setCustomCommand(e.target.value)}
                className="h-8 w-full rounded-md border border-content/10 bg-content/[0.04] px-2.5 font-mono text-[12px] text-content outline-none placeholder:font-sans placeholder:text-content/35 focus:border-accent/45"
              />
            </div>
            <div className="grid grid-cols-[140px_1fr] gap-2 items-center">
              <Select
                label="Protocol"
                value={customProtocol}
                options={[
                  { value: "acp", label: "ACP (stdio)" },
                  { value: "generic", label: "Generic CLI" },
                ]}
                onChange={(v) => {
                  const next = v as CustomCliProtocol;
                  setCustomProtocol(next);
                  if (next === "acp" && !customArgs.trim()) setCustomArgs("--acp");
                  if (next === "generic" && customArgs === "--acp") setCustomArgs("-p {prompt}");
                }}
              />
              <input
                type="text"
                placeholder="Args template (e.g. --acp or -p {prompt})"
                value={customArgs}
                onChange={(e) => setCustomArgs(e.target.value)}
                className="h-8 w-full rounded-md border border-content/10 bg-content/[0.04] px-2.5 font-mono text-[12px] text-content outline-none placeholder:font-sans placeholder:text-content/35 focus:border-accent/45"
              />
            </div>
            <input
              type="text"
              placeholder="Optional models (comma-separated, e.g. default, fast)"
              value={customModels}
              onChange={(e) => setCustomModels(e.target.value)}
              className="h-8 w-full rounded-md border border-content/10 bg-content/[0.04] px-2.5 text-[12px] text-content outline-none placeholder:text-content/35 focus:border-accent/45"
            />
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] text-content/70">{customTestStatus ?? ""}</span>
              <div className="flex items-center gap-2">
                <SecondaryButton
                  onClick={() => {
                    setCustomTestStatus("Checking…");
                    void testCustomCliBinary(customCommand).then((res) => {
                      setCustomTestStatus(
                        res.ok ? `Found: ${res.path}` : `Not found: ${res.error ?? "unknown"}`,
                      );
                    });
                  }}
                >
                  Test
                </SecondaryButton>
                <SecondaryButton
                  onClick={() => {
                    if (!customName.trim() || !customCommand.trim()) {
                      setCustomTestStatus("Display Name and Command are required.");
                      return;
                    }
                    const payload = {
                      name: customName.trim(),
                      command: customCommand.trim(),
                      argsTemplate: customArgs.trim(),
                      protocol: customProtocol,
                      models: customModels
                        .split(",")
                        .map((m) => m.trim())
                        .filter(Boolean),
                    };
                    if (editingCustomCliId) {
                      updateCustomCli(editingCustomCliId, payload);
                    } else {
                      addCustomCli({ ...payload, enabled: true });
                    }
                    resetCustomForm();
                  }}
                >
                  {editingCustomCliId ? "Update CLI" : "Save CLI"}
                </SecondaryButton>
              </div>
            </div>
          </div>
        )}

        {customClis.map((cli) => {
          const testStatus = customRowTestById[cli.id];
          return (
            <Row
              key={cli.id}
              label={cli.name}
              description={
                testStatus
                  ? `${cli.protocol.toUpperCase()} · ${cli.command} ${cli.argsTemplate} — ${testStatus}`
                  : `${cli.protocol.toUpperCase()} · ${cli.command} ${cli.argsTemplate}`.trim()
              }
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <SecondaryButton
                  onClick={() => {
                    setCustomRowTestById((prev) => ({
                      ...prev,
                      [cli.id]: "Checking…",
                    }));
                    void testCustomCliBinary(cli.command).then((res) => {
                      setCustomRowTestById((prev) => ({
                        ...prev,
                        [cli.id]: res.ok
                          ? `Found: ${res.path}`
                          : `Not found: ${res.error ?? "unknown"}`,
                      }));
                    });
                  }}
                >
                  Test
                </SecondaryButton>
                <SecondaryButton
                  onClick={() => {
                    setEditingCustomCliId(cli.id);
                    setCustomName(cli.name);
                    setCustomCommand(cli.command);
                    setCustomArgs(cli.argsTemplate);
                    setCustomProtocol(cli.protocol);
                    setCustomModels(cli.models.join(", "));
                    setCustomTestStatus(null);
                    setAddingCustomCli(true);
                  }}
                >
                  Edit
                </SecondaryButton>
                <Toggle
                  on={cli.enabled}
                  onChange={(enabled) => updateCustomCli(cli.id, { enabled })}
                  label={`Enable ${cli.name}`}
                />
                <SecondaryButton
                  onClick={() => {
                    if (editingCustomCliId === cli.id) {
                      resetCustomForm();
                    }
                    removeCustomCli(cli.id);
                  }}
                >
                  Remove
                </SecondaryButton>
              </div>
            </Row>
          );
        })}
      </Group>

      <AgentPolicySettings />

      <AuditLog />

      <LicenseSettings />

      <Diagnostics />

      <Group title="Advanced">
        <Row
          id="idle-agents"
          label="Keep idle agents ready"
          description="A finished conversation keeps its agent CLI running for a few minutes, so a follow-up starts instantly. Each one can hold a few hundred MB of memory. Past this many, the one idle longest stops early; it resumes on your next message after a short restart. Choose None on a machine short on memory."
        >
          <Segmented
            label="Keep idle agents ready"
            value={String(idleAgentLimit)}
            options={IDLE_AGENT_LIMITS.map((limit) => ({
              value: String(limit),
              label: limit === 0 ? "None" : String(limit),
            }))}
            onChange={onIdleAgentLimit}
          />
        </Row>
        <Row
          id="idle-agent-timeout"
          label="Idle CLI auto-sleep"
          description="Automatically stop idle background CLI processes after this many minutes without a new turn. Resume state is kept, so your next message picks up where you left off."
        >
          <Segmented
            label="Idle CLI auto-sleep"
            value={String(idleAgentTimeout)}
            options={IDLE_AGENT_TIMEOUT_MINUTES.map((minutes) => ({
              value: String(minutes),
              label: `${minutes}m`,
            }))}
            onChange={onIdleAgentTimeout}
          />
        </Row>
        <Row
          id="claude-hooks"
          label="Claude Code hooks"
          description="Run the hooks configured in your settings.json files — PreToolUse command rewrites, blocks, notifications, and the rest — just as the Claude Code CLI would. Turn this off if a hook is misbehaving and you need the session back. Takes effect on the next turn."
        >
          <Toggle
            label="Claude Code hooks"
            on={claudeHooks}
            onChange={onClaudeHooks}
          />
        </Row>
      </Group>
    </>
  );
}

function UsageDisplaySettings() {
  const showRemainingUsage = useShowRemainingUsage();
  const maskEmails = useMaskEmails();
  return (
    <Group title="Usage and privacy">
      <Row
        id="show-remaining-usage"
        label="Show remaining usage"
        description="Fill usage meters with what is left in each limit instead of what has been used."
      >
        <Toggle
          label="Show remaining usage"
          on={showRemainingUsage}
          onChange={saveShowRemainingUsage}
        />
      </Row>
      <Row
        id="mask-emails"
        label="Mask account emails"
        description="Blur account emails in Settings and the usage popover until you click one, so they stay out of screenshots."
      >
        <Toggle
          label="Mask account emails"
          on={maskEmails}
          onChange={saveMaskEmails}
        />
      </Row>
    </Group>
  );
}

type AccountEditor = {
  provider: ProviderAccountProvider;
  accountId?: string;
  label: string;
};

function ProviderAccountsSettings() {
  const [version, setVersion] = useState(0);
  const [editor, setEditor] = useState<AccountEditor | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => subscribeProviderAccounts(() => setVersion((value) => value + 1)),
    [],
  );

  const startAdd = (provider: ProviderAccountProvider) => {
    setError(null);
    setEditor({ provider, label: "" });
  };

  const startRename = (account: ProviderAccount) => {
    setError(null);
    setEditor({
      provider: account.provider,
      accountId: account.id,
      label: account.label,
    });
  };

  const submitEditor = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor || !editor.label.trim() || working) return;
    const key = editor.accountId
      ? `rename:${editor.provider}:${editor.accountId}`
      : `add:${editor.provider}`;
    setWorking(key);
    setError(null);
    try {
      if (editor.accountId) {
        renameProviderAccount(editor.provider, editor.accountId, editor.label);
      } else {
        const account = newProviderAccount(editor.provider, editor.label);
        await loginHarness(editor.provider, account.id);
        saveProviderAccount(account);
      }
      setEditor(null);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not save this account",
      );
    } finally {
      setWorking(null);
    }
  };

  const removeAccount = async (account: ProviderAccount) => {
    if (account.isDefault || working) return;
    const confirmed = await ask(
      `Remove “${account.label}”? Its stored credentials will be deleted and any running turns for this account will stop. Existing conversations stay in history, but cannot continue until you switch accounts.`,
      {
        title: `Remove ${HARNESS_TITLE[account.provider]} account`,
        kind: "warning",
        okLabel: "Remove account",
        cancelLabel: "Cancel",
      },
    );
    if (!confirmed) return;
    const key = `remove:${account.provider}:${account.id}`;
    setWorking(key);
    setError(null);
    try {
      await removeProviderAccountCredentials(account.provider, account.id);
      removeProviderAccount(account.provider, account.id);
      clearCachedRateLimits(account.provider, account.id);
      if (
        editor?.provider === account.provider &&
        editor.accountId === account.id
      ) {
        setEditor(null);
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not remove this account",
      );
    } finally {
      setWorking(null);
    }
  };

  const identities = useProviderAccountIdentities(
    PROVIDER_ACCOUNT_PROVIDERS.flatMap(providerAccounts),
    version,
  );
  const usage = useProviderAccountUsage(version);

  return (
    <Group
      id="provider-accounts"
      title="Accounts"
      description="Create isolated sign-ins for providers that support account profiles. Account switching stays available from the usage control in the footer."
      action={<AccountUsageRefresh usage={usage} />}
    >
      {PROVIDER_ACCOUNT_PROVIDERS.map((provider) => {
        const accounts = providerAccounts(provider);
        const adding = editor?.provider === provider && !editor.accountId;
        return (
          <div
            key={provider}
            className="border-b border-content/5 last:border-b-0"
          >
            <div className="flex items-center gap-4 px-4 py-3.5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-content/[0.05] ring-1 ring-inset ring-content/[0.06]">
                  <HarnessIcon harness={provider} className="size-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-content">
                    {HARNESS_TITLE[provider]}
                  </div>
                  <div className="mt-0.5 text-[11px] text-content/40">
                    {accounts.length}{" "}
                    {accounts.length === 1 ? "account" : "accounts"}
                  </div>
                </div>
              </div>
              {supportsAccountProfiles(provider) ? (
                <button
                  type="button"
                  disabled={Boolean(working)}
                  onClick={() => startAdd(provider)}
                  className="flex shrink-0 items-center gap-1.5 rounded-md border border-content/10 px-2.5 py-1 text-[12px] text-content/70 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.97] disabled:cursor-default disabled:opacity-40"
                >
                  <Plus className="size-3.5" strokeWidth={1.75} aria-hidden />
                  Add account
                </button>
              ) : null}
            </div>
            <div className="border-t border-content/5 bg-content/[0.015] pl-10">
              {accounts.map((account) => {
                const editing =
                  editor?.provider === provider &&
                  editor.accountId === account.id;
                const removing = working === `remove:${provider}:${account.id}`;
                const identity = identities[identityKey(account)];
                const orgTag = identityOrganizationTag(identity);
                const limits = usage.usage[accountUsageKey(account)];
                return editing ? (
                  <ProviderAccountEditor
                    key={account.id}
                    editor={editor}
                    working={Boolean(working)}
                    onLabel={(label) =>
                      setEditor((current) =>
                        current ? { ...current, label } : current,
                      )
                    }
                    onCancel={() => setEditor(null)}
                    onSubmit={submitEditor}
                  />
                ) : (
                  <div
                    key={account.id}
                    className="flex h-12 items-center gap-3 border-b border-content/5 px-4 py-2 last:border-b-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[12px] text-content/85">
                          {account.label}
                        </span>
                        {orgTag ? (
                          <span className="max-w-[8rem] shrink-0 truncate rounded bg-content/[0.07] px-1 text-[9px] leading-4 text-content/50">
                            {orgTag}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex min-w-0 items-center gap-2.5 text-[10px]">
                        <AccountStatusLabel
                          status={accountStatus(limits, usage.now)}
                          className="shrink-0"
                        />
                        <ProviderAccountSubtitle
                          identity={identity}
                          fallback={
                            account.isDefault
                              ? "Provider CLI profile"
                              : "Isolated profile"
                          }
                          className="truncate text-content/30"
                        />
                      </div>
                    </div>
                    <AccountUsageMeters limits={limits} now={usage.now} />
                    <div className="flex w-24 shrink-0 items-center justify-end gap-1">
                      {account.isDefault ? (
                        <span className="mr-1 text-[10px] font-medium uppercase tracking-wide text-content/30">
                          Default
                        </span>
                      ) : null}
                      <button
                        type="button"
                        disabled={Boolean(working)}
                        aria-label={`Rename ${account.label}`}
                        title="Rename account"
                        onClick={() => startRename(account)}
                        className="grid size-7 place-items-center rounded-md text-content/40 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.96] disabled:opacity-35"
                      >
                        <Pencil className="size-3.5" strokeWidth={1.75} />
                      </button>
                      {!account.isDefault ? (
                        <button
                          type="button"
                          disabled={Boolean(working)}
                          aria-label={`Remove ${account.label}`}
                          title="Remove account"
                          onClick={() => void removeAccount(account)}
                          className="grid size-7 place-items-center rounded-md text-content/35 transition-transform duration-150 hover:bg-red-400/10 hover:text-red-400 active:scale-[0.96] disabled:opacity-35"
                        >
                          {removing ? (
                            <Loader className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="size-3.5" strokeWidth={1.75} />
                          )}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {adding && editor ? (
                <ProviderAccountEditor
                  editor={editor}
                  working={Boolean(working)}
                  onLabel={(label) =>
                    setEditor((current) =>
                      current ? { ...current, label } : current,
                    )
                  }
                  onCancel={() => setEditor(null)}
                  onSubmit={submitEditor}
                />
              ) : null}
            </div>
          </div>
        );
      })}
      {error ? (
        <p
          className="border-t border-content/5 px-4 py-2.5 text-[11px] leading-4 text-red-400"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </Group>
  );
}

function ProviderAccountEditor({
  editor,
  working,
  onLabel,
  onCancel,
  onSubmit,
}: {
  editor: AccountEditor;
  working: boolean;
  onLabel: (label: string) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const adding = !editor.accountId;
  return (
    <form
      className="flex h-12 items-center border-b border-content/5 px-4 py-2 last:border-b-0"
      onSubmit={onSubmit}
    >
      <div
        data-provider-account-editor-field
        className="flex items-center pr-1 h-8 min-w-0 flex-1 overflow-hidden rounded-md border border-content/10 bg-content/[0.04] focus-within:border-accent/45"
      >
        <label className="h-full min-w-0 flex-1">
          <span className="sr-only">Account name</span>
          <input
            autoFocus
            type="text"
            maxLength={48}
            value={editor.label}
            disabled={working}
            placeholder="Work or Personal"
            aria-label={`${adding ? "New" : "Rename"} ${HARNESS_TITLE[editor.provider]} account`}
            onChange={(event) => onLabel(event.target.value)}
            className="h-full w-full bg-transparent px-2.5 text-[12px] text-content outline-none placeholder:text-content/25 disabled:opacity-50"
          />
        </label>
        <button
          type="button"
          disabled={working}
          onClick={onCancel}
          className="flex h-6 shrink-0 items-center rounded-[4.5px] bg-content/[0.05] px-2.5 text-[11px] text-content/45 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.97] disabled:opacity-40"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={working || !editor.label.trim()}
          className="ml-1 flex h-6 shrink-0 items-center gap-1.5 rounded-[4.5px] bg-content px-2.5 text-[11px] font-medium text-background-base transition-transform duration-150 hover:bg-content/85 active:scale-[0.97] disabled:cursor-default disabled:opacity-40"
        >
          {working ? <Loader className="size-3 animate-spin" /> : null}
          {adding
            ? working
              ? "Waiting for browser…"
              : "Sign in and add"
            : "Save"}
        </button>
      </div>
    </form>
  );
}

/** The icon the project rail shows: custom logo, else the project mascot. */
function ProjectScopeIcon({ path }: { path: string }) {
  const logos = useTabGroupLogos();
  const [colors] = useState(loadTabGroupColors);
  const [customColors] = useState(loadTabGroupCustomColors);
  const [mascots] = useState(loadTabGroupMascots);
  const key = projectKey(path);
  const name = projectName(path);
  const logoPath = resolveTabGroupLogo(key, logos);
  if (logoPath) {
    return (
      <ProjectLogoIcon
        path={logoPath}
        className="size-4 rounded-sm"
        imageClassName="size-4"
      />
    );
  }
  return (
    <ProjectMascot
      project={name}
      color={resolveTabGroupColor(key, colors, customColors, name)}
      name={resolveTabGroupMascot(key, mascots)}
      className="size-3.5"
    />
  );
}

function ProviderRow({
  harness,
  selectedModel,
  isDefault,
  inPicker,
  pickerLocked = false,
  onDefault,
  onModelChange,
  onPickerVisible,
}: {
  harness: HarnessId;
  selectedModel: string;
  isDefault: boolean;
  inPicker: boolean;
  /** Globally hidden providers cannot be turned on per project. */
  pickerLocked?: boolean;
  onDefault: (harness: HarnessId, model: string) => void;
  onModelChange: (harness: HarnessId, model: string) => void;
  onPickerVisible: (visible: boolean) => void;
}) {
  const models = modelsFor(harness);
  const available = isHarnessAvailable(harness);
  const [retrying, setRetrying] = useState(false);
  const current =
    models.length > 0 ? resolveModel(harness, selectedModel) : null;

  useEffect(() => {
    if (!available || hasLiveCatalog(harness)) return;
    void refreshHarnessCatalogs([harness]);
  }, [available, harness]);

  return (
    <Row
      label={
        <span className="flex items-center gap-2">
          <HarnessIcon harness={harness} className="size-4 shrink-0" />
          {HARNESS_TITLE[harness]}
          <ProviderBinaryControl provider={harness} />
          {isDefault ? (
            <span className="rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-content/60">
              Default
            </span>
          ) : null}
        </span>
      }
      description={
        available
          ? `${models.length} ${models.length === 1 ? "model" : "models"} available.`
          : harnessUnavailableHint(harness)
      }
    >
      {current ? (
        <Select
          label={`${HARNESS_TITLE[harness]} model`}
          value={current.id}
          onChange={(next) => onModelChange(harness, next)}
          onOpen={() => {
            // Opening the dropdown is an explicit refresh: fallbacks keep
            // `models` non-empty, and routine refreshes skip once a live
            // catalog exists, so force this one past that skip.
            if (available) {
              void refreshHarnessCatalogs([harness], { force: true });
            }
          }}
          options={models.map((item) => ({
            value: item.id,
            label: item.name,
          }))}
        />
      ) : null}
      <SecondaryButton
        onClick={() => current && onDefault(harness, current.id)}
        disabled={isDefault || !current}
      >
        {isDefault ? "Default" : "Use by default"}
      </SecondaryButton>
      {available ? (
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-content/50">
            {pickerLocked ? "Hidden globally" : "Show in picker"}
          </span>
          <Toggle
            label={`Show ${HARNESS_TITLE[harness]} in the model picker`}
            on={inPicker}
            onChange={onPickerVisible}
            disabled={pickerLocked}
          />
        </div>
      ) : (
        <SecondaryButton
          onClick={() => {
            if (retrying) return;
            setRetrying(true);
            void probeHarnessAvailability({ force: true })
              .then(() => {
                if (isHarnessAvailable(harness)) {
                  return refreshHarnessCatalogs([harness], { force: true });
                }
                return undefined;
              })
              .finally(() => setRetrying(false));
          }}
          disabled={retrying}
        >
          {retrying ? "Checking…" : "Retry"}
        </SecondaryButton>
      )}
    </Row>
  );
}
