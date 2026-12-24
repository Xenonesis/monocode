import { useState } from "react";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { AlertCircle, CheckCircle, File, Gauge, GitPullRequest, Inbox, Lock, Plus, Search, StickyNote, Terminal } from "../../../shared/ui/icons";
import { ProjectLogoIcon } from "../../projects/ui/ProjectLogoIcon";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { automationTriggers } from "../model/automations";
import type { Automation } from "../model/automations";
import { AUTOMATION_TEMPLATE_CATEGORIES, templatesForCategory } from "../model/automationTemplates";
import type { AutomationTemplate, AutomationTemplateCategoryId, AutomationTemplateIcon } from "../model/automationTemplates";
import { formatRelativeTime } from "../../inbox/model/githubTasks";
import { resolveModel } from "../../sessions/model/models";
import { projectKey, projectName } from "../../../shared/lib/paths";
import { resolveTabGroupColor, resolveTabGroupLabel, resolveTabGroupLogo, resolveTabGroupMascot } from "../../workspace/model/tabGroups";
import { TriggerMark, triggerLabel } from "./AutomationTriggers";
import { ToggleSwitch } from "./AutomationControls";

export function AutomationCard({
  automation,
  active,
  logos,
  labels,
  mascots,
  colors,
  customColors,
  onSelect,
  onToggle,
}: {
  automation: Automation;
  active: boolean;
  logos: Record<string, string>;
  labels: Record<string, string>;
  mascots: Record<string, string>;
  colors: Record<string, number>;
  customColors: Record<string, string>;
  onSelect: () => void;
  onToggle: (enabled: boolean) => void;
}) {
  const seed = projectName(automation.cwd);
  const key = projectKey(automation.cwd);
  const project = resolveTabGroupLabel(key, labels, seed);
  const logoPath = resolveTabGroupLogo(key, logos);
  const mascotName = resolveTabGroupMascot(key, mascots);
  const mascotColor = resolveTabGroupColor(key, colors, customColors, seed);
  const lastRun = automation.lastRunAt
    ? formatRelativeTime(new Date(automation.lastRunAt).toISOString())
    : null;
  const model = resolveModel(automation.harness, automation.model);
  return (
    <div
      className={`group relative rounded-md border ${
        active
          ? "border-transparent bg-selection"
          : "border-transparent hover:bg-content/5"
      }`}
    >
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        aria-label={`Open ${automation.name}`}
        onClick={onSelect}
        className="block w-full rounded-md px-2.5 py-2 text-left"
      >
        <span className="flex min-w-0 items-center gap-1.5 pr-8 text-[10px] text-content/45">
          <TriggerMark
            kind={
              automationTriggers(automation)[0]?.kind ?? automation.triggerKind
            }
            className="size-3"
          />
          <span className="min-w-0 truncate">{triggerLabel(automation)}</span>
        </span>
        <span className="mt-1 block truncate text-[13px] font-semibold text-content">
          {automation.name}
        </span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] text-content/45">
          {logoPath ? (
            <ProjectLogoIcon
              path={logoPath}
              className="size-3.5 shrink-0 rounded-sm"
              imageClassName="size-3.5"
            />
          ) : (
            <ProjectMascot
              project={seed}
              color={mascotColor}
              name={mascotName}
              className="size-3 shrink-0"
            />
          )}
          <span className="min-w-0 truncate">{project}</span>
          {lastRun ? (
            <>
              <span className="shrink-0">·</span>
              <span className="shrink-0">{lastRun}</span>
            </>
          ) : null}
          <span
            title={model.name}
            className="ml-auto flex min-w-0 max-w-28 items-center gap-1 text-content/50"
          >
            <HarnessIcon
              harness={automation.harness}
              className="size-3.5 shrink-0"
            />
            <span className="min-w-0 truncate">{model.name}</span>
          </span>
        </span>
      </button>
      <span className="absolute right-2.5 top-2 flex">
        <ToggleSwitch
          label={`${automation.enabled ? "Pause" : "Enable"} ${automation.name}`}
          on={automation.enabled}
          onChange={onToggle}
          compact
        />
      </span>
    </div>
  );
}

export function AutomationPicker({
  onBlank,
  onPick,
}: {
  onBlank: () => void;
  onPick: (template: AutomationTemplate) => void;
}) {
  const [category, setCategory] =
    useState<AutomationTemplateCategoryId>("popular");
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const templates = templatesForCategory(category);

  return (
    <div
      ref={lockOverscroll}
      className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-none"
    >
      <div className="mx-auto w-full max-w-5xl px-8 pt-5 pb-10">
        <h1 className="text-[20px] font-semibold leading-tight text-content">
          New automation
        </h1>
        <p className="mt-1.5 text-[13px] text-content/50">
          Pick an example or start from scratch.
        </p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {AUTOMATION_TEMPLATE_CATEGORIES.map((option) => {
            const selected = option.id === category;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setCategory(option.id)}
                className={`h-7 rounded-full px-3 text-[12px] font-medium ${
                  selected
                    ? "bg-content text-background-base"
                    : "text-content/55 hover:bg-content/8 hover:text-content"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 min-[780px]:grid-cols-2">
          <button
            type="button"
            onClick={onBlank}
            className="flex min-h-37 flex-col rounded-xl border border-dashed border-content/15 p-4 text-left hover:border-content/25 hover:bg-content/5"
          >
            <div className="flex gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-content/8 text-content/70">
                <Plus className="size-4" strokeWidth={1.75} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-medium text-content">
                  Start from scratch
                </span>
                <span className="mt-1 block text-[12px] leading-snug text-content/50">
                  Write your own instructions and choose a trigger.
                </span>
              </span>
            </div>
          </button>
          {templates.map((template) => {
            const Icon = TEMPLATE_ICONS[template.icon];
            return (
              <button
                key={template.id}
                type="button"
                onClick={() => onPick(template)}
                className="flex min-h-37 flex-col rounded-xl border border-content/10 p-4 text-left hover:border-content/16 hover:bg-content/5"
              >
                <div className="flex gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-content/8 text-content/70">
                    <Icon className="size-4" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-content">
                      {template.name}
                    </span>
                    <span className="mt-1 block text-[12px] leading-snug text-content/50">
                      {template.description}
                    </span>
                  </span>
                </div>
                <span className="mt-auto flex min-w-0 items-center gap-1.5 pt-3 text-[11px] text-content/45">
                  <TriggerMark
                    kind={template.trigger.kind}
                    className="size-3"
                  />
                  <span className="min-w-0 truncate">
                    {template.triggerLabel}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const TEMPLATE_ICONS: Record<AutomationTemplateIcon, typeof Search> = {
  search: Search,
  alert: AlertCircle,
  file: File,
  check: CheckCircle,
  lock: Lock,
  pr: GitPullRequest,
  inbox: Inbox,
  gauge: Gauge,
  terminal: Terminal,
  note: StickyNote,
};
