import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, LoaderCircle, Plus, Search, Zap } from "../../../shared/ui/icons";
import { OverlayNav } from "../../../app/shell/TitleBar";
import { WindowControls } from "../../../app/shell/WindowControls";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { createManualAutomationRun, deleteAutomation, draftFromAutomation, draftFromTemplate, listAutomationRuns, listAutomations, newAutomationDraft, peekAutomations, saveAutomation, setAutomationEnabled, subscribeAutomations } from "../model/automations";
import type { Automation, AutomationDraft, AutomationRun } from "../model/automations";
import type { AutomationTemplate } from "../model/automationTemplates";
import { defaultSessionChoice, firstEnabledHarness, modelsFor, preferredModelId } from "../../sessions/model/models";
import { projectKey, projectName } from "../../../shared/lib/paths";
import { IS_MAC } from "../../../platform/tauri/platform";
import { looksLikeProject } from "../../projects/model/recents";
import type { RecentProject } from "../../projects/model/recents";
import { inProjectScope } from "../../projects/model/projectScope";
import { loadTabGroupColors, loadTabGroupCustomColors, loadTabGroupLabels, loadTabGroupMascots, resolveTabGroupLabel } from "../../workspace/model/tabGroups";
import { AutomationCard, AutomationPicker } from "./AutomationCard";
import { AutomationEditor } from "./AutomationEditor";

type Props = {
  tabbed?: boolean;
  besideRail?: boolean;
  compactRail?: boolean;
  cwd?: string;
  /** Lists only automations that run in this project, plus project-less ones. */
  scopeProject?: string;
  recents: RecentProject[];
  onClose: () => void;
  onToggleSidebar?: () => void;
  onLaunch: (
    automation: Automation,
    run: AutomationRun,
  ) => void | Promise<void>;
  onOpenSession: (sessionId: string) => void | Promise<void>;
};

let rememberedAutomationId: string | null = null;

export function AutomationsView({
  tabbed = false,
  besideRail = false,
  compactRail = false,
  cwd,
  scopeProject,
  recents,
  onClose,
  onToggleSidebar,
  onLaunch,
  onOpenSession,
}: Props) {
  return (
    <div
      role="region"
      aria-label="Automations"
      data-app-automations
      className="flex min-h-0 min-w-0 flex-1 flex-col text-content"
    >
      {!tabbed ? (
        <div
          data-app-view-header
          className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
          data-tauri-drag-region="deep"
        >
          {IS_MAC && compactRail ? <div className="w-4 shrink-0" /> : null}
          {IS_MAC && !besideRail ? <div className="w-[78px] shrink-0" /> : null}
          {besideRail ? null : (
            <OverlayNav onBack={onClose} onToggleSidebar={onToggleSidebar} />
          )}
          <div className="flex min-w-0 flex-1 items-center gap-2 px-3 text-[13px]">
            <Zap
              className="size-3.5 shrink-0 text-content/45"
              strokeWidth={1.75}
            />
            <span className="min-w-0 truncate text-content">Automations</span>
          </div>
          {IS_MAC ? null : <WindowControls />}
        </div>
      ) : null}
      <AutomationsContent
        cwd={cwd}
        scopeProject={scopeProject}
        recents={recents}
        onLaunch={onLaunch}
        onOpenSession={onOpenSession}
      />
    </div>
  );
}

function AutomationsContent({
  cwd,
  scopeProject,
  recents,
  onLaunch,
  onOpenSession,
}: Pick<
  Props,
  "cwd" | "scopeProject" | "recents" | "onLaunch" | "onOpenSession"
>) {
  const [automations, setAutomations] = useState<Automation[]>(
    () => peekAutomations() ?? [],
  );
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(
    rememberedAutomationId,
  );
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(() => peekAutomations() === null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<AutomationDraft | null>(null);
  const [pickerOpen, setPickerOpen] = useState(() => rememberedAutomationId === null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const logos = useTabGroupLogos();
  const [groupLabels] = useState(loadTabGroupLabels);
  const [groupMascots] = useState(loadTabGroupMascots);
  const [groupColors] = useState(loadTabGroupColors);
  const [groupCustomColors] = useState(loadTabGroupCustomColors);

  const refresh = useCallback(async () => {
    try {
      const next = await listAutomations();
      setAutomations(next);
      setSelectedId((current) => {
        const preferred = current ?? rememberedAutomationId;
        return preferred && next.some((entry) => entry.id === preferred)
          ? preferred
          : (next[0]?.id ?? null);
      });
      setError(null);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return subscribeAutomations(() => void refresh());
  }, [refresh]);

  const scoped = useMemo(
    () =>
      scopeProject
        ? automations.filter((automation) =>
            inProjectScope(automation.cwd, scopeProject),
          )
        : automations,
    [automations, scopeProject],
  );
  // One from another project stays remembered, but a scoped list opens on its
  // own first automation instead.
  const shownId =
    scopeProject && !scoped.some((entry) => entry.id === selectedId)
      ? (scoped[0]?.id ?? null)
      : selectedId;

  useEffect(() => {
    rememberedAutomationId = selectedId;
  }, [selectedId]);

  useEffect(() => {
    if (!shownId) {
      setRuns([]);
      return;
    }
    let cancelled = false;
    void listAutomationRuns(shownId)
      .then((next) => {
        if (!cancelled) setRuns(next);
      })
      .catch(() => {
        if (!cancelled) setRuns([]);
      });
    return () => {
      cancelled = true;
    };
  }, [automations, shownId]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return scoped.filter((automation) => {
      if (!needle) return true;
      const project = resolveTabGroupLabel(
        projectKey(automation.cwd),
        groupLabels,
        projectName(automation.cwd),
      );
      return `${automation.name}\n${automation.prompt}\n${project}\n${automation.cwd}`
        .toLocaleLowerCase()
        .includes(needle);
    });
  }, [scoped, groupLabels, query]);
  const selected = automations.find((entry) => entry.id === shownId) ?? null;

  const defaultDraftTarget = () => {
    const project =
      cwd && looksLikeProject(cwd) ? cwd : (recents[0]?.path ?? "~");
    const preferred = defaultSessionChoice(project);
    const harness = firstEnabledHarness(
      project,
      selected?.harness ?? preferred.harness,
    );
    const model =
      (selected?.harness === harness ? selected.model : undefined) ??
      (preferred.harness === harness ? preferred.model : undefined) ??
      modelsFor(harness)[0]?.id ??
      preferredModelId(harness);
    return { project, harness, model };
  };

  const beginCreate = () => {
    setPickerOpen(true);
    setDraft(null);
  };

  const beginBlank = () => {
    const { project, harness, model } = defaultDraftTarget();
    setPickerOpen(false);
    setDraft(newAutomationDraft(project, harness, model));
  };

  const beginFromTemplate = (template: AutomationTemplate) => {
    const { project, harness, model } = defaultDraftTarget();
    setPickerOpen(false);
    setDraft(draftFromTemplate(project, harness, model, template));
  };

  const onSave = async (event: FormEvent, nextDraft: AutomationDraft) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const saved = await saveAutomation(nextDraft);
      setPickerOpen(false);
      setDraft(null);
      setSelectedId(saved.id);
      await refresh();
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  const onRun = async (automation: Automation) => {
    if (running) return;
    setRunning(automation.id);
    try {
      const run = await createManualAutomationRun(automation.id);
      await onLaunch(automation, run);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRunning(null);
    }
  };

  const onDelete = async (automation: Automation) => {
    if (!window.confirm(`Delete “${automation.name}” and its run history?`))
      return;
    try {
      await deleteAutomation(automation.id);
      setSelectedId(null);
      await refresh();
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const onToggle = async (automation: Automation, enabled: boolean) => {
    try {
      await setAutomationEnabled(automation, enabled);
      await refresh();
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const editorDraft = pickerOpen
    ? null
    : (draft ?? (selected ? draftFromAutomation(selected) : null));
  const listLock = useLockOverscroll<HTMLDivElement>();

  return (
    <div className="flex min-h-0 min-w-0 flex-1 text-content">
      <aside className="flex w-[280px] shrink-0 flex-col border-r border-stroke">
        <div className="flex h-9 shrink-0 items-center gap-1 border-b border-stroke px-2">
          <label className="relative flex h-7 min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute left-2 size-3 shrink-0 text-content/40" />
            <span className="sr-only">Filter automations</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter automations"
              spellCheck={false}
              autoComplete="off"
              className="h-7 w-full rounded-md bg-transparent pl-7 pr-2 text-[12px] outline-none placeholder:text-content/40"
            />
          </label>
          <button
            type="button"
            title="New automation"
            aria-label="New automation"
            onClick={beginCreate}
            className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content"
          >
            <Plus className="size-3.5" strokeWidth={1.75} />
          </button>
        </div>
        <div
          ref={listLock}
          className="min-h-0 flex-1 overflow-y-auto overscroll-none p-1.5"
        >
          {loading ? (
            <div className="grid place-items-center py-12 text-content/35">
              <LoaderCircle className="size-4 animate-spin" />
            </div>
          ) : visible.length > 0 ? (
            <ul className="space-y-0.5">
              {visible.map((automation) => (
                <li key={automation.id}>
                  <AutomationCard
                    automation={automation}
                    active={
                      !pickerOpen &&
                      automation.id === selected?.id &&
                      (!draft || draft.id === automation.id)
                    }
                    logos={logos}
                    labels={groupLabels}
                    mascots={groupMascots}
                    colors={groupColors}
                    customColors={groupCustomColors}
                    onSelect={() => {
                      setPickerOpen(false);
                      setDraft(null);
                      setSelectedId(automation.id);
                    }}
                    onToggle={(enabled) => void onToggle(automation, enabled)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-8 text-center text-[12px] text-content/45">
              {query.trim() ? "No matching automations" : "No automations yet"}
            </p>
          )}
        </div>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        {error ? (
          <div className="m-4 flex shrink-0 items-start gap-2 rounded-lg border border-red-400/20 bg-red-400/8 px-3 py-2 text-[12px] text-red-300">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
        {loading && !editorDraft ? (
          <div className="grid min-h-0 flex-1 place-items-center text-content/35">
            <LoaderCircle className="size-4 animate-spin" />
          </div>
        ) : editorDraft ? (
          <AutomationEditor
            key={editorDraft.id ?? "new"}
            draft={editorDraft}
            recents={recents}
            runs={editorDraft.id ? runs : []}
            saving={saving}
            running={editorDraft.id === running}
            dirty={draft != null}
            onChange={setDraft}
            onClose={() => {
              setDraft(null);
              if (!editorDraft.id) setPickerOpen(true);
            }}
            onSubmit={(event) => onSave(event, editorDraft)}
            onRun={
              selected && editorDraft.id
                ? () => void onRun(selected)
                : undefined
            }
            onDelete={
              selected && editorDraft.id
                ? () => void onDelete(selected)
                : undefined
            }
            onOpenSession={async (sessionId) => {
              try {
                await onOpenSession(sessionId);
              } catch (reason: unknown) {
                setError(
                  reason instanceof Error ? reason.message : String(reason),
                );
              }
            }}
          />
        ) : (
          <AutomationPicker onBlank={beginBlank} onPick={beginFromTemplate} />
        )}
      </main>
    </div>
  );
}
