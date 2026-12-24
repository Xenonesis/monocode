import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import { AccessPicker } from "../../sessions/ui/AccessPicker";
import { ChevronDown, ChevronRight, LoaderCircle, MoreHorizontal, Play, Plus, Search, Trash2 } from "../../../shared/ui/icons";
import { ModelControlPills, ModelPicker } from "../../sessions/ui/ModelPicker";
import { Popover } from "../../../shared/ui/Popover";
import { SearchableProjectPicker } from "../../projects/ui/SearchableProjectPicker";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { SkillPromptField } from "../../skills/ui/SkillPromptField";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { applyTriggers, createAutomationTrigger } from "../model/automations";
import type { AutomationDraft, AutomationRun, AutomationTrigger, AutomationTriggerKind } from "../model/automations";
import { AZUREDEVOPS_CHANGE_EVENT, azureDevOpsConnected } from "../../inbox/model/azureDevOps";
import { githubStatus } from "../../inbox/model/githubTasks";
import { GITLAB_CHANGE_EVENT, gitlabConnected } from "../../inbox/model/gitlab";
import { LAYER } from "../../../shared/lib/layers";
import { LINEAR_CHANGE_EVENT, linearConnected } from "../../inbox/model/linear";
import { JIRA_CHANGE_EVENT, jiraConnected } from "../../inbox/model/jira";
import { looksLikeProject } from "../../projects/model/recents";
import type { RecentProject } from "../../projects/model/recents";
import { loadSessionFolders, subscribeSessionFolders } from "../../sessions/model/sessionFolders";
import { loadModelControls, subscribeModelControls } from "../../settings/model/settings";
import { TRIGGER_CATEGORIES, TRIGGER_EVENTS, TriggerMark, TriggerRow, triggerName } from "./AutomationTriggers";
import type { TriggerEvent } from "./AutomationTriggers";
import { ACTION_FILLED, ACTION_OUTLINE, PageTab, SectionTitle, SettingsRow, SettingsSelect, ToggleSwitch } from "./AutomationControls";
import { RUN_GRID, RunRow } from "./AutomationRuns";

export function AutomationEditor({
  draft,
  recents,
  runs,
  saving,
  running,
  dirty,
  onChange,
  onClose,
  onSubmit,
  onRun,
  onDelete,
  onOpenSession,
}: {
  draft: AutomationDraft;
  recents: RecentProject[];
  runs: AutomationRun[];
  saving: boolean;
  running: boolean;
  dirty: boolean;
  onChange: (draft: AutomationDraft) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
  onRun?: () => void;
  onDelete?: () => void;
  onOpenSession: (sessionId: string) => void | Promise<void>;
}) {
  const [tab, setTab] = useState<"settings" | "history">("settings");
  const settingsTabId = useId();
  const historyTabId = useId();
  const tabPanelId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [triggerOpen, setTriggerOpen] = useState(false);
  const [triggerQuery, setTriggerQuery] = useState("");
  const [triggerCategory, setTriggerCategory] =
    useState<AutomationTriggerKind | null>(null);
  const triggerButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const triggerCategoryAnchors = useRef<
    Partial<Record<AutomationTriggerKind, HTMLButtonElement>>
  >({});
  const [providerConnected, setProviderConnected] = useState({
    github: false,
    linear: false,
    jira: false,
    gitlab: false,
    azuredevops: false,
  });
  const controlsBeside =
    useSyncExternalStore(subscribeModelControls, loadModelControls) ===
    "beside";
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void Promise.all([
        githubStatus()
          .then((status) => status.connected)
          .catch(() => false),
        linearConnected()
          .then((status) => status.connected)
          .catch(() => false),
        jiraConnected()
          .then((status) => status.connected)
          .catch(() => false),
        gitlabConnected()
          .then((status) => status.connected)
          .catch(() => false),
        azureDevOpsConnected()
          .then((status) => status.connected)
          .catch(() => false),
      ]).then(([github, linear, jira, gitlab, azuredevops]) => {
        if (!cancelled) {
          setProviderConnected({ github, linear, jira, gitlab, azuredevops });
        }
      });
    };
    load();
    window.addEventListener(LINEAR_CHANGE_EVENT, load);
    window.addEventListener(JIRA_CHANGE_EVENT, load);
    window.addEventListener(GITLAB_CHANGE_EVENT, load);
    window.addEventListener(AZUREDEVOPS_CHANGE_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(LINEAR_CHANGE_EVENT, load);
      window.removeEventListener(JIRA_CHANGE_EVENT, load);
      window.removeEventListener(GITLAB_CHANGE_EVENT, load);
      window.removeEventListener(AZUREDEVOPS_CHANGE_EVENT, load);
    };
  }, []);
  const triggerReady = (kind: AutomationTriggerKind) => {
    if (kind === "time") return true;
    return providerConnected[kind];
  };
  const valid =
    draft.name.trim().length > 0 &&
    draft.prompt.trim().length > 0 &&
    looksLikeProject(draft.cwd) &&
    draft.model.length > 0;
  const [sessionFolders, setSessionFolders] = useState(() =>
    loadSessionFolders(draft.cwd),
  );
  useEffect(() => {
    setSessionFolders(loadSessionFolders(draft.cwd));
    return subscribeSessionFolders(draft.cwd, () => {
      setSessionFolders(loadSessionFolders(draft.cwd));
    });
  }, [draft.cwd]);
  const folderOptions = useMemo(() => {
    const options = [
      { value: "", label: "None" },
      ...sessionFolders.map((folder) => ({
        value: folder.id,
        label: folder.name,
        keywords: folder.name,
      })),
    ];
    if (
      draft.sessionFolderId &&
      !sessionFolders.some((folder) => folder.id === draft.sessionFolderId)
    ) {
      options.push({
        value: draft.sessionFolderId,
        label: "Removed folder",
        keywords: draft.sessionFolderId,
      });
    }
    return options;
  }, [draft.sessionFolderId, sessionFolders]);
  const update = <K extends keyof AutomationDraft>(
    key: K,
    value: AutomationDraft[K],
  ) => onChange({ ...draft, [key]: value });
  const triggerCategories = useMemo(
    () =>
      TRIGGER_CATEGORIES.filter((option) =>
        option.label
          .toLocaleLowerCase()
          .includes(triggerQuery.toLocaleLowerCase()),
      ),
    [triggerQuery],
  );
  useEffect(() => {
    if (
      triggerCategory &&
      !triggerCategories.some((option) => option.value === triggerCategory)
    ) {
      setTriggerCategory(null);
    }
  }, [triggerCategories, triggerCategory]);
  const setTriggers = (triggers: AutomationTrigger[]) =>
    onChange(applyTriggers(draft, triggers));
  const selectTrigger = (kind: AutomationTriggerKind, event: TriggerEvent) => {
    if (draft.triggers.length >= 20 || !triggerReady(kind)) {
      setTriggerCategory(null);
      setTriggerOpen(false);
      return;
    }
    setTriggers([
      ...draft.triggers,
      createAutomationTrigger(kind, event.value),
    ]);
    setTriggerCategory(null);
    setTriggerOpen(false);
  };
  const updateTrigger = (next: AutomationTrigger) =>
    setTriggers(
      draft.triggers.map((trigger) =>
        trigger.id === next.id ? next : trigger,
      ),
    );

  const historyAvailable = Boolean(draft.id);
  const showingHistory = historyAvailable && tab === "history";

  return (
    <form className="flex min-h-0 min-w-0 flex-1 flex-col" onSubmit={onSubmit}>
      <div className="relative w-full shrink-0 border-b border-stroke">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2.5 px-8 pt-5">
          <header className="flex flex-col gap-2.5">
            <div className="flex items-start gap-6">
              <input
                autoFocus
                aria-label="Automation name"
                value={draft.name}
                onChange={(event) => update("name", event.target.value)}
                placeholder="Untitled"
                className="min-w-0 flex-1 bg-transparent text-[20px] font-semibold leading-tight text-content outline-none placeholder:text-content/35"
              />
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                {!draft.id || dirty ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className={ACTION_OUTLINE}
                  >
                    {draft.id ? "Reset" : "Cancel"}
                  </button>
                ) : null}
                {onRun ? (
                  <button
                    type="button"
                    onClick={onRun}
                    disabled={running}
                    className={ACTION_OUTLINE}
                  >
                    {running ? (
                      <LoaderCircle className="size-3.5 animate-spin" />
                    ) : (
                      <Play className="size-3.5" />
                    )}
                    Run now
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={!valid || saving || (!!draft.id && !dirty)}
                  className={ACTION_FILLED}
                >
                  {saving ? (
                    <LoaderCircle className="size-3.5 animate-spin" />
                  ) : null}
                  {draft.id ? "Save" : "Create"}
                </button>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-[12px] text-content/50">
              <ToggleSwitch
                label={draft.enabled ? "Pause automation" : "Enable automation"}
                on={draft.enabled}
                onChange={(enabled) => update("enabled", enabled)}
                compact
              />
              <span className="shrink-0">
                {draft.enabled ? "Active" : "Inactive"}
              </span>
              <span
                aria-hidden
                className="h-3 ml-2 w-px shrink-0 bg-content/15"
              />
              <SearchableProjectPicker
                cwd={draft.cwd}
                recents={recents}
                onSelectProject={(cwd) =>
                  onChange({ ...draft, cwd, sessionFolderId: "" })
                }
              />
              {onDelete ? (
                <>
                  <span
                    aria-hidden
                    className="h-3 w-px shrink-0 bg-content/15"
                  />
                  <button
                    ref={menuButton}
                    type="button"
                    title="Automation actions"
                    aria-label="Automation actions"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((open) => !open)}
                    className={`grid size-6.5 shrink-0 place-items-center rounded-md ${
                      menuOpen
                        ? "bg-selection text-content"
                        : "text-content/50 hover:bg-content/5 hover:text-content"
                    }`}
                  >
                    <MoreHorizontal className="size-3.5" strokeWidth={1.75} />
                  </button>
                  {menuOpen ? (
                    <Popover
                      anchor={menuButton}
                      side="bottom"
                      align="start"
                      gap={4}
                      width={200}
                      constrainHeight={false}
                      role="menu"
                      aria-label="Automation actions"
                      onDismiss={() => setMenuOpen(false)}
                      className="p-1"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onDelete();
                        }}
                        className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-red-300/90 hover:bg-red-500/15"
                      >
                        <Trash2 className="size-3.5" strokeWidth={1.75} />
                        Delete automation
                      </button>
                    </Popover>
                  ) : null}
                </>
              ) : null}
            </div>
          </header>
          {historyAvailable ? (
            <div
              role="tablist"
              aria-label="Automation view"
              className="flex h-9 items-stretch gap-4"
            >
              <PageTab
                id={settingsTabId}
                controls={tabPanelId}
                label="Settings"
                selected={!showingHistory}
                onSelect={() => setTab("settings")}
              />
              <PageTab
                id={historyTabId}
                controls={tabPanelId}
                label="Run history"
                selected={showingHistory}
                onSelect={() => setTab("history")}
              />
            </div>
          ) : (
            <div className="pb-5" />
          )}
        </div>
      </div>

      <div
        ref={lockOverscroll}
        id={historyAvailable ? tabPanelId : undefined}
        role={historyAvailable ? "tabpanel" : undefined}
        aria-labelledby={
          historyAvailable
            ? showingHistory
              ? historyTabId
              : settingsTabId
            : undefined
        }
        className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-none"
      >
        {!showingHistory ? (
          <div className="mx-auto w-full max-w-5xl space-y-8 px-8 py-5 pb-10">
            <section>
              <SectionTitle>Triggers</SectionTitle>
              <div className="mt-3 rounded-md border border-content/10">
                {draft.triggers.length > 0 ? (
                  <ul className="px-3 py-1.5">
                    {draft.triggers.map((trigger) => (
                      <li key={trigger.id}>
                        <TriggerRow
                          trigger={trigger}
                          cwd={draft.cwd}
                          onChange={updateTrigger}
                          onRemove={() =>
                            setTriggers(
                              draft.triggers.filter(
                                (entry) => entry.id !== trigger.id,
                              ),
                            )
                          }
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
                {draft.triggers.length > 0 ? (
                  <div className="border-t border-content/8" />
                ) : null}
                <button
                  ref={triggerButton}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={triggerOpen}
                  disabled={draft.triggers.length >= 20}
                  onClick={() => {
                    setTriggerQuery("");
                    setTriggerCategory(null);
                    setTriggerOpen((open) => !open);
                  }}
                  className={`flex h-12 w-full items-center gap-2 px-3 text-left text-[13px] text-content/55 transition-colors duration-150 ease-out hover:bg-content/4 hover:text-content disabled:pointer-events-none disabled:opacity-40 ${
                    draft.triggers.length > 0 ? "rounded-b-md" : "rounded-md"
                  }`}
                >
                  <Plus className="size-3.5" />
                  Add Trigger
                </button>
              </div>
              {triggerOpen ? (
                <Popover
                  anchor={triggerButton}
                  side="bottom"
                  align="start"
                  gap={4}
                  width={250}
                  role="menu"
                  aria-label="Choose automation trigger"
                  layer={LAYER.popover}
                  ignore="[data-trigger-submenu]"
                  onDismiss={() => {
                    setTriggerCategory(null);
                    setTriggerOpen(false);
                  }}
                  className="overflow-hidden"
                >
                  <label className="flex h-11 items-center gap-2.5 border-b border-stroke px-3 text-content/45 focus-within:text-content/70">
                    <Search className="size-3.5 shrink-0" strokeWidth={1.75} />
                    <span className="sr-only">Search triggers</span>
                    <input
                      autoFocus
                      value={triggerQuery}
                      onChange={(event) => setTriggerQuery(event.target.value)}
                      placeholder="Search triggers"
                      className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/35"
                    />
                  </label>
                  <div className="p-1">
                    {triggerCategories.map((option) => {
                      const ready = triggerReady(option.value);
                      return (
                        <button
                          key={option.value}
                          ref={(node) => {
                            if (node)
                              triggerCategoryAnchors.current[option.value] =
                                node;
                            else
                              delete triggerCategoryAnchors.current[
                                option.value
                              ];
                          }}
                          type="button"
                          role="menuitem"
                          aria-haspopup={ready ? "menu" : undefined}
                          aria-expanded={triggerCategory === option.value}
                          aria-disabled={ready ? undefined : true}
                          title={
                            ready
                              ? undefined
                              : `Connect ${option.label} in Settings`
                          }
                          onMouseEnter={() =>
                            setTriggerCategory(ready ? option.value : null)
                          }
                          onFocus={() =>
                            setTriggerCategory(ready ? option.value : null)
                          }
                          onClick={() => {
                            if (!ready) return;
                            setTriggerCategory(option.value);
                          }}
                          className={`flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] ${
                            !ready
                              ? "cursor-default text-content/35"
                              : triggerCategory === option.value
                                ? "bg-selection text-content"
                                : "text-content/70 hover:bg-content/5 hover:text-content"
                          }`}
                        >
                          <TriggerMark
                            kind={option.value}
                            className="size-3.5 shrink-0"
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {option.label}
                          </span>
                          {ready ? (
                            <ChevronRight className="size-3.5 text-content/45" />
                          ) : (
                            <span className="shrink-0 text-[11px] text-content/35">
                              Not connected
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {triggerCategories.length === 0 ? (
                      <p className="px-2 py-5 text-center text-[12px] text-content/40">
                        No matching triggers
                      </p>
                    ) : null}
                  </div>
                </Popover>
              ) : null}
              {triggerOpen &&
              triggerCategory &&
              triggerCategories.some(
                (option) => option.value === triggerCategory,
              ) &&
              triggerReady(triggerCategory) ? (
                <Popover
                  anchor={
                    triggerCategoryAnchors.current[triggerCategory] ?? null
                  }
                  side="right"
                  align="start"
                  gap={4}
                  width={220}
                  maxHeight={360}
                  role="menu"
                  aria-label={`${triggerName(triggerCategory)} events`}
                  layer={LAYER.submenu}
                  data-trigger-submenu
                  onDismiss={(reason) => {
                    if (reason === "escape") setTriggerCategory(null);
                  }}
                  className="overflow-y-auto p-1"
                >
                  {TRIGGER_EVENTS[triggerCategory].map((event) => (
                    <button
                      key={event.value}
                      type="button"
                      role="menuitem"
                      onClick={() => selectTrigger(triggerCategory, event)}
                      className="flex h-9 w-full items-center rounded-lg px-2 text-left text-[13px] text-content/75 hover:bg-content/5 hover:text-content"
                    >
                      {event.label}
                    </button>
                  ))}
                </Popover>
              ) : null}
            </section>

            <section>
              <SectionTitle>Instructions</SectionTitle>
              <div className="relative mt-3 rounded-md border border-content/10 bg-content/3 backdrop-blur-sm has-focus:border-content/20">
                <PromptField
                  value={draft.prompt}
                  harness={draft.harness}
                  cwd={draft.cwd}
                  onChange={(prompt) => update("prompt", prompt)}
                />
                <div className="flex items-center gap-1 px-2 pb-2">
                  <div className="flex min-w-0 flex-1 items-center overflow-x-auto">
                    <div className="flex shrink-0 items-center gap-1">
                      <ModelPicker
                        harness={draft.harness}
                        model={draft.model}
                        values={draft.modelSettings}
                        project={draft.cwd}
                        hideSettings={controlsBeside}
                        onChange={(harness, model) =>
                          onChange({ ...draft, harness, model })
                        }
                        onSettingsChange={(modelSettings) =>
                          update("modelSettings", modelSettings)
                        }
                      />
                      {controlsBeside ? (
                        <ModelControlPills
                          harness={draft.harness}
                          model={draft.model}
                          values={draft.modelSettings}
                          onSettingsChange={(modelSettings) =>
                            update("modelSettings", modelSettings)
                          }
                        />
                      ) : null}
                      {draft.harness !== "fx" ? (
                        <AccessPicker
                          value={draft.runtimeMode}
                          harness={draft.harness}
                          onChange={(runtimeMode) =>
                            update("runtimeMode", runtimeMode)
                          }
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
              <p className="mt-2 px-1 text-[11px] text-content/35">
                Skills, @file references, and built-in commands work here.
              </p>
            </section>

            <section>
              <SectionTitle>Session</SectionTitle>
              <div className="mt-3 divide-y divide-content/7 rounded-md border border-content/10">
                <SettingsRow
                  label="Working copy"
                  hint="This repo, or a fresh worktree"
                >
                  <SettingsSelect
                    label="Working copy"
                    value={
                      draft.workspaceMode === "worktree"
                        ? "worktree"
                        : "current"
                    }
                    options={WORKSPACE_OPTIONS}
                    onChange={(value) =>
                      onChange({
                        ...draft,
                        workspaceMode: value as "current" | "worktree",
                        worktreeCwd: "",
                        reuseSession: value === "current" && draft.reuseSession,
                      })
                    }
                  />
                </SettingsRow>
                <SettingsRow
                  label="Conversation"
                  hint="New chat, or continue the last run"
                >
                  <SettingsSelect
                    label="Conversation"
                    value={draft.reuseSession ? "reuse" : "fresh"}
                    disabled={draft.workspaceMode === "worktree"}
                    options={CONVERSATION_OPTIONS}
                    onChange={(value) =>
                      update("reuseSession", value === "reuse")
                    }
                  />
                </SettingsRow>
                <SettingsRow
                  label="Session folder"
                  hint="Where runs appear in the sidebar"
                >
                  <SearchableSelect
                    variant="pill"
                    searchable={folderOptions.length > 6}
                    align="end"
                    label="Session folder"
                    value={draft.sessionFolderId}
                    options={folderOptions}
                    onChange={(value) => update("sessionFolderId", value)}
                  />
                </SettingsRow>
              </div>
            </section>

            <details className="rounded-md border border-content/10">
              <summary className="flex min-h-14 cursor-default list-none items-center justify-between gap-3 px-4 active:opacity-75">
                <span>
                  <span className="block text-[13px] font-medium text-content/75">
                    Advanced
                  </span>
                  <span className="mt-0.5 block text-[11px] text-content/40">
                    Catch-up window for missed runs
                  </span>
                </span>
                <ChevronDown className="size-3.5 text-content/40" />
              </summary>
              <div className="divide-y divide-content/7 border-t border-content/8">
                <SettingsRow
                  label="Missed-run grace"
                  hint="Catch up if a scheduled run was missed"
                >
                  <SettingsSelect
                    label="Missed-run grace"
                    value={String(draft.missedRunGraceMinutes)}
                    options={GRACE_OPTIONS}
                    onChange={(value) =>
                      update("missedRunGraceMinutes", Number(value))
                    }
                  />
                </SettingsRow>
              </div>
            </details>
          </div>
        ) : (
          <section className="mx-auto w-full max-w-5xl px-8 py-5 pb-10">
            <SectionTitle>Run history</SectionTitle>
            {runs.length > 0 ? (
              <div className="mt-3 overflow-hidden rounded-md border border-content/10">
                <div className={`${RUN_GRID} h-10 text-[11px] text-content/40`}>
                  <span>Trigger</span>
                  <span>Triggered</span>
                  <span>Status</span>
                  <span className="text-right">Duration</span>
                </div>
                <ul className="divide-y divide-content/8 border-t border-content/8">
                  {runs.slice(0, 100).map((run) => (
                    <RunRow
                      key={run.id}
                      run={run}
                      draft={draft}
                      onOpenSession={onOpenSession}
                    />
                  ))}
                </ul>
              </div>
            ) : (
              <div className="mt-3 rounded-md border border-dashed border-content/10 px-4 py-16 text-center text-[12px] text-content/40">
                This automation has not run yet.
              </div>
            )}
          </section>
        )}
      </div>
    </form>
  );
}

function PromptField({
  value,
  harness,
  cwd,
  onChange,
}: {
  value: string;
  harness: AutomationDraft["harness"];
  cwd: string;
  onChange: (value: string) => void;
}) {
  return (
    <SkillPromptField
      value={value}
      harness={harness}
      cwd={cwd}
      onChange={onChange}
    />
  );
}

const WORKSPACE_OPTIONS = [
  { value: "current", label: "Current" },
  { value: "worktree", label: "Fresh worktree" },
] as const;

const CONVERSATION_OPTIONS = [
  { value: "fresh", label: "Start fresh" },
  { value: "reuse", label: "Continue last" },
] as const;

const GRACE_OPTIONS = [
  { value: "0", label: "Do not catch up" },
  { value: "30", label: "30 minutes" },
  { value: "120", label: "2 hours" },
  { value: "720", label: "12 hours" },
  { value: "1440", label: "24 hours" },
] as const;
