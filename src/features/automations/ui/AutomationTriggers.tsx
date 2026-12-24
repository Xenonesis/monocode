import { useEffect, useState } from "react";
import { Clock, X } from "../../../shared/ui/icons";
import { InboxProviderMark } from "../../inbox/ui/InboxProviderMark";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { AUTOMATION_WEEKDAYS, automationScheduleLabel, automationTriggers, gmtOffsetLabel, nextAutomationRunAt, nextRunPreview } from "../model/automations";
import type { Automation, AutomationTrigger, AutomationTriggerKind } from "../model/automations";
import { gitBranches } from "../../../platform/tauri/fs";
import { looksLikeProject } from "../../projects/model/recents";

export const TRIGGER_CATEGORIES: readonly {
  value: AutomationTriggerKind;
  label: string;
}[] = [
  { value: "time", label: "Scheduled" },
  { value: "github", label: "GitHub" },
  { value: "linear", label: "Linear" },
  { value: "jira", label: "Jira" },
  { value: "gitlab", label: "GitLab" },
  { value: "azuredevops", label: "Azure DevOps" },
];

export type TriggerEvent = {
  value: string;
  label: string;
};

export const TRIGGER_EVENTS: Record<AutomationTriggerKind, readonly TriggerEvent[]> = {
  time: [
    { value: "hourly", label: "Hourly" },
    { value: "daily", label: "Daily" },
    { value: "weekdays", label: "Weekdays" },
    { value: "weekly", label: "Weekly" },
  ],
  github: [
    { value: "draft_opened", label: "Draft opened" },
    { value: "pull_request_opened", label: "Pull request opened" },
    { value: "issue_opened", label: "Issue opened" },
  ],
  linear: [{ value: "issue_created", label: "Issue created" }],
  jira: [{ value: "issue_created", label: "Issue appeared" }],
  gitlab: [
    { value: "merge_request_opened", label: "Merge request opened" },
    { value: "issue_opened", label: "Issue opened" },
  ],
  azuredevops: [
    { value: "pull_request_appeared", label: "Pull request appeared" },
    { value: "work_item_appeared", label: "Work item appeared" },
  ],
};

export function TriggerMark({
  kind,
  className,
}: {
  kind: AutomationTriggerKind;
  className?: string;
}) {
  if (kind === "time") {
    return <Clock className={className} strokeWidth={1.75} />;
  }
  return <InboxProviderMark provider={kind} className={className} />;
}

export function triggerName(kind: AutomationTriggerKind): string {
  return (
    TRIGGER_CATEGORIES.find((option) => option.value === kind)?.label ?? kind
  );
}

export function findTriggerEvent(
  kind: AutomationTriggerKind,
  value: string,
): TriggerEvent | undefined {
  return TRIGGER_EVENTS[kind].find((event) => event.value === value);
}

export function triggerLabel(automation: Automation): string {
  const triggers = automationTriggers(automation);
  if (triggers.length === 0) return "No trigger";
  const first = triggers[0]!;
  const label =
    first.kind === "time"
      ? automationScheduleLabel(first)
      : (findTriggerEvent(first.kind, first.event)?.label ??
        triggerName(first.kind));
  return triggers.length > 1 ? `${label} +${triggers.length - 1}` : label;
}

export function TriggerRow({
  trigger,
  cwd,
  onChange,
  onRemove,
}: {
  trigger: AutomationTrigger;
  cwd: string;
  onChange: (trigger: AutomationTrigger) => void;
  onRemove: () => void;
}) {
  const [branches, setBranches] = useState<string[]>([]);
  const projectPath = looksLikeProject(cwd) ? cwd : "";
  const push = trigger.event === "push_to_branch";
  useEffect(() => {
    if (!projectPath || !push) {
      setBranches([]);
      return;
    }
    let cancelled = false;
    void gitBranches(projectPath).then(
      (info) => {
        if (!cancelled) setBranches(info.branches.map((branch) => branch.name));
      },
      () => {
        if (!cancelled) setBranches([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [projectPath, push]);
  const branchOptions = branches.map((name) => ({ value: name, label: name }));
  if (
    trigger.branch &&
    !branchOptions.some((option) => option.value === trigger.branch)
  ) {
    branchOptions.unshift({ value: trigger.branch, label: trigger.branch });
  }
  const nextAt = trigger.kind === "time" ? nextAutomationRunAt(trigger) : 0;

  return (
    <div className="group flex min-h-10 items-center gap-2.5 py-1">
      <TriggerMark
        kind={trigger.kind}
        className="size-3.5 shrink-0 text-content/45"
      />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-content/70">
        {trigger.kind === "time" ? (
          <TimeTriggerSentence
            trigger={trigger}
            nextAt={nextAt}
            onChange={onChange}
          />
        ) : (
          <EventTriggerSentence
            trigger={trigger}
            branchOptions={branchOptions}
            projectChosen={Boolean(projectPath)}
            onChange={onChange}
          />
        )}
      </div>
      <button
        type="button"
        aria-label="Remove trigger"
        onClick={onRemove}
        className="grid size-7 shrink-0 place-items-center rounded-md text-content/35 opacity-0 transition-opacity duration-150 ease-out group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-content/8 hover:text-content focus-visible:opacity-100"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

function TimeTriggerSentence({
  trigger,
  nextAt,
  onChange,
}: {
  trigger: AutomationTrigger;
  nextAt: number;
  onChange: (trigger: AutomationTrigger) => void;
}) {
  const dayOptions = AUTOMATION_WEEKDAYS.map((label, value) => ({
    value: String(value),
    label,
  }));
  const minuteOptions = [0, 15, 30, 45].map((value) => ({
    value: String(value),
    label: `:${String(value).padStart(2, "0")}`,
  }));
  const prefix =
    trigger.scheduleKind === "hourly"
      ? "Every hour at"
      : trigger.scheduleKind === "daily"
        ? "Every day at"
        : trigger.scheduleKind === "weekdays"
          ? "Every weekday at"
          : "Every week on";
  return (
    <>
      <span>{prefix}</span>
      {trigger.scheduleKind === "weekly" ? (
        <>
          <TriggerPill
            label="Day"
            value={String(trigger.dayOfWeek)}
            options={dayOptions}
            onChange={(value) =>
              onChange({ ...trigger, dayOfWeek: Number(value) })
            }
          />
          <span>at</span>
        </>
      ) : null}
      {trigger.scheduleKind === "hourly" ? (
        <TriggerPill
          label="Minute"
          value={String(trigger.minute)}
          options={minuteOptions}
          onChange={(value) => onChange({ ...trigger, minute: Number(value) })}
        />
      ) : (
        <TriggerPill
          label="Time"
          value={trigger.time}
          options={timeOptions(trigger.time)}
          onChange={(value) => onChange({ ...trigger, time: value })}
        />
      )}
      <span className="text-content/45">{gmtOffsetLabel()}</span>
      <span className="ml-1 text-content/35">{nextRunPreview(nextAt)}</span>
    </>
  );
}

function EventTriggerSentence({
  trigger,
  branchOptions,
  projectChosen,
  onChange,
}: {
  trigger: AutomationTrigger;
  branchOptions: { value: string; label: string }[];
  projectChosen: boolean;
  onChange: (trigger: AutomationTrigger) => void;
}) {
  const stem =
    trigger.event === "push_to_branch"
      ? "Push"
      : (findTriggerEvent(trigger.kind, trigger.event)?.label ?? trigger.event);
  const push = trigger.event === "push_to_branch";
  return (
    <>
      <span>{stem}</span>
      {push ? (
        <>
          <span>on</span>
          <TriggerPill
            label="Branch"
            value={trigger.branch}
            options={branchOptions}
            placeholder="Select a branch"
            disabled={!projectChosen}
            emptyLabel={
              projectChosen ? "No branches found" : "Choose a project first"
            }
            onChange={(value) => onChange({ ...trigger, branch: value })}
          />
        </>
      ) : null}
      <span>by</span>
      <TriggerPill
        label="Actor"
        value={trigger.actor || "anyone"}
        options={[{ value: "anyone", label: "Anyone" }]}
        onChange={(value) => onChange({ ...trigger, actor: value })}
      />
    </>
  );
}

function TriggerPill({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled,
  emptyLabel,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string; keywords?: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  emptyLabel?: string;
}) {
  return (
    <SearchableSelect
      label={label}
      value={value}
      options={options}
      onChange={onChange}
      placeholder={placeholder}
      disabled={disabled}
      emptyLabel={emptyLabel}
      variant="pill"
      searchable={options.length > 8}
    />
  );
}

function timeOptions(current: string) {
  const options = Array.from({ length: 24 }, (_, hour) => {
    const prefix = String(hour).padStart(2, "0");
    return [
      { value: `${prefix}:00`, label: `${prefix}:00` },
      { value: `${prefix}:30`, label: `${prefix}:30` },
    ];
  }).flat();
  if (current && !options.some((option) => option.value === current)) {
    options.unshift({ value: current, label: current });
  }
  return options;
}
