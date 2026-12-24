import { Inbox, PanelLeft, Search, Settings, StickyNote, Zap } from "../../../shared/ui/icons";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MOD } from "../../../platform/tauri/platform";
import { collectRailProjects } from "../../../features/projects/model/recents";
import type { RecentProject } from "../../../features/projects/model/recents";
import { InboxNotificationMenu } from "../../../features/inbox/ui/InboxNotificationMenu";
import { useRailTooltip } from "../RailTooltip";
import { listPulseAgents, PULSE_AGENT_STATUS_LABEL, pulseAgentLook, pulseAgentsSnapshot, subscribePulseAgents } from "../../../features/pulses/model/mono";
import type { PulseAgentStatus } from "../../../features/pulses/model/mono";
import { PulseAgentRailMascot } from "../../../features/pulses/ui/MonoRailMascot";
import { useRailPulseAgentsPinned } from "../../../features/settings/model/displayPrefs";
import type { PickerPulseAgents } from "../../../features/projects/ui/SearchableProjectPicker";
import { unreadBadge, unreadLabel } from "../MonoRailSection";
import type { PulseAgentRailProps } from "../MonoRailSection";
import { SearchableProjectPickerWithMenu } from "./ProjectSpacesBar";
import { COMPACT_TAB_ICONS, TAB_LABELS } from "./SidebarPrimitives";
import type { SidebarTab } from "./SidebarPrimitives";
import type { Props } from "../Sidebar";

export function CompactProjectRail({
  cwd,
  recents,
  busy,
  tabs,
  activeTab,
  tabShown,
  changesLabel,
  changeAdditions,
  changeDeletions,
  hasChanges,
  hasUnseenFinished,
  inboxUnseen,
  onSelectProject,
  onOpenProject,
  onRemoveProject,
  onTabChange,
  onSearch,
  searchActive,
  onOpenInbox,
  inboxActive,
  onOpenNotificationSettings,
  onOpenNotes,
  notesActive,
  onOpenAutomations,
  automationsActive,
  onOpenSettings,
  onTogglePanel,
  onLeaveActive,
  titleBarAbove,
  pulseAgents,
  pulseAgentViewActive = false,
}: {
  cwd: string;
  recents: RecentProject[];
  busy: boolean;
  tabs: SidebarTab[];
  activeTab: SidebarTab;
  tabShown: boolean;
  changesLabel: string;
  changeAdditions: number;
  changeDeletions: number;
  hasChanges: boolean;
  /** A session here finished a reply the user has not opened. */
  hasUnseenFinished: boolean;
  inboxUnseen: boolean;
  onSelectProject?: (path: string) => void;
  onOpenProject?: () => void;
  onRemoveProject?: Props["onRemoveProject"];
  onTabChange: (tab: SidebarTab) => void;
  onSearch?: () => void;
  searchActive: boolean;
  onOpenInbox?: () => void;
  inboxActive: boolean;
  onOpenNotificationSettings?: (projectPath?: string) => void;
  onOpenNotes?: () => void;
  notesActive: boolean;
  onOpenAutomations?: () => void;
  automationsActive: boolean;
  onOpenSettings?: () => void;
  onTogglePanel?: () => void;
  onLeaveActive?: () => void;
  titleBarAbove: boolean;
  /** Monos have no row here, so the project button lists them too. */
  pulseAgents?: PulseAgentRailProps;
  /** A Mono fills the main area: no workspace tab is the current one. */
  pulseAgentViewActive?: boolean;
}) {
  const pulseAgentsSnap = useSyncExternalStore(subscribePulseAgents, pulseAgentsSnapshot);
  const pulseAgentsPinned = useRailPulseAgentsPinned();
  const pulseAgentItems = useMemo(() => {
    if (!pulseAgents) return [];
    return listPulseAgents().map((pulseAgent) => ({
      id: pulseAgent.id,
      ...pulseAgentLook(pulseAgent),
      status: pulseAgents.states.get(pulseAgent.id)?.status ?? "idle",
    }));
    // The roster is read through its snapshot.
  }, [pulseAgents, pulseAgentsSnap]);
  const pickerPulseAgents = useMemo((): PickerPulseAgents | undefined => {
    if (!pulseAgents) return undefined;
    return {
      // Pinned Monos have their own buttons; the picker keeps "New mono".
      items: pulseAgentsPinned ? [] : pulseAgentItems,
      activeId: pulseAgents.activeId,
      onOpen: pulseAgents.onOpen,
      onCreate: pulseAgents.onCreate,
    };
  }, [pulseAgents, pulseAgentItems, pulseAgentsPinned]);
  const [inboxMenu, setInboxMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const inboxTrigger = useRef<HTMLElement | null>(null);
  const action = (active: boolean, open?: () => void) =>
    active && onLeaveActive ? onLeaveActive : open;
  const workspaceActive =
    !searchActive &&
    !inboxActive &&
    !notesActive &&
    !automationsActive &&
    !pulseAgentViewActive;
  const openWorkspaceTab = (nextTab: SidebarTab) => {
    if (!workspaceActive) onLeaveActive?.();
    onTabChange(nextTab);
  };
  const railTooltip = useRailTooltip();

  return (
    <nav
      aria-label="Project shortcuts"
      data-compact-project-rail
      {...railTooltip.handlers}
      className="sidebar-glass relative flex h-full w-12 shrink-0 flex-col items-center"
    >
      {titleBarAbove ? null : (
        <div
          className="h-10 w-full shrink-0 border-b border-stroke"
          data-tauri-drag-region="deep"
        />
      )}
      <span
        aria-hidden
        data-compact-rail-divider
        className={`pointer-events-none absolute bottom-0 right-0 w-px bg-stroke ${
          titleBarAbove ? "top-0" : "top-10"
        }`}
      />
      <div
        data-compact-rail-actions
        className="flex w-full shrink-0 flex-col items-center gap-1.5 py-1.5"
      >
        <CompactRailAction
          label="Expand projects"
          tooltip={false}
          icon={PanelLeft}
          onClick={onTogglePanel}
        />
        {pulseAgents && pulseAgentsPinned && pulseAgentItems.length ? (
          <>
            <div
              role="group"
              aria-label="Pulses"
              data-compact-rail-monos
              className="flex flex-col items-center gap-1.5"
            >
              {pulseAgentItems.map((pulseAgent) => (
                <CompactRailPulseAgent
                  key={pulseAgent.id}
                  name={pulseAgent.name}
                  mascot={pulseAgent.mascot}
                  color={pulseAgent.color}
                  status={pulseAgent.status}
                  active={pulseAgent.id === pulseAgents.activeId}
                  unseen={
                    pulseAgent.id === pulseAgents.activeId
                      ? 0
                      : (pulseAgents.unseenCounts?.get(pulseAgent.id) ?? 0)
                  }
                  onClick={() => pulseAgents.onOpen(pulseAgent.id)}
                />
              ))}
            </div>
            <span
              aria-hidden
              data-compact-rail-monos-divider
              className="h-px w-6 shrink-0 bg-stroke"
            />
          </>
        ) : null}
        {onSelectProject ? (
          <SearchableProjectPickerWithMenu
            cwd={cwd}
            recents={recents}
            busy={busy}
            compact
            className="w-full justify-center"
            onSelectProject={onSelectProject}
            onOpenProject={onOpenProject}
            onRemoveProject={onRemoveProject}
            onOpenNotificationSettings={onOpenNotificationSettings}
            pulseAgents={pickerPulseAgents}
          />
        ) : null}
        <div
          role="tablist"
          aria-label="Workspace"
          aria-orientation="vertical"
          className="flex flex-col items-center gap-1.5"
        >
          {tabs.map((itemId) => (
            <CompactRailAction
              key={itemId}
              tab
              label={
                itemId === "changes"
                  ? changesLabel
                  : itemId === "sessions" && hasUnseenFinished
                    ? "Sessions, new replies"
                    : TAB_LABELS[itemId]
              }
              tipLabel={TAB_LABELS[itemId]}
              diff={
                itemId === "changes"
                  ? { additions: changeAdditions, deletions: changeDeletions }
                  : undefined
              }
              icon={COMPACT_TAB_ICONS[itemId]}
              active={workspaceActive && tabShown && activeTab === itemId}
              dot={
                (itemId === "changes" && hasChanges) ||
                (itemId === "sessions" && hasUnseenFinished)
              }
              onClick={() => openWorkspaceTab(itemId)}
            />
          ))}
        </div>
        <CompactRailAction
          label="Search"
          shortcut={`${MOD}K`}
          icon={Search}
          active={searchActive}
          onClick={action(searchActive, onSearch)}
        />
        <CompactRailAction
          label={inboxUnseen ? "Inbox, new items" : "Inbox"}
          icon={Inbox}
          active={inboxActive}
          dot={inboxUnseen}
          onClick={action(inboxActive, onOpenInbox)}
          onOpenContextMenu={(x, y) => {
            inboxTrigger.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            setInboxMenu({ x, y });
          }}
        />
        {onOpenNotes ? (
          <CompactRailAction
            label="Notes"
            icon={StickyNote}
            active={notesActive}
            onClick={action(notesActive, onOpenNotes)}
          />
        ) : null}
        <CompactRailAction
          label="Automations"
          icon={Zap}
          active={automationsActive}
          onClick={action(automationsActive, onOpenAutomations)}
        />
      </div>
      <div className="min-h-2 flex-1" />
      <div className="flex w-full flex-col items-center gap-1 py-1.5">
        <CompactRailAction
          label="Settings"
          shortcut={`${MOD},`}
          tooltip={false}
          icon={Settings}
          onClick={onOpenSettings}
        />
      </div>
      {inboxMenu ? (
        <InboxNotificationMenu
          {...inboxMenu}
          projectPaths={[...collectRailProjects(recents, cwd).keys()]}
          onOpenSettings={onOpenNotificationSettings}
          onClose={() => {
            setInboxMenu(null);
            inboxTrigger.current?.focus();
          }}
        />
      ) : null}
      {railTooltip.tooltip}
    </nav>
  );
}

function CompactRailPulseAgent({
  name,
  mascot,
  color,
  status,
  active,
  unseen,
  onClick,
}: {
  name: string;
  mascot: string;
  color: string;
  status: PulseAgentStatus;
  active: boolean;
  /** Replies the user has not read. */
  unseen: number;
  onClick: () => void;
}) {
  const label = `${name}, ${PULSE_AGENT_STATUS_LABEL[status]}`;
  return (
    <button
      type="button"
      data-rail-tip={name}
      data-rail-tip-detail={
        unseen
          ? `${PULSE_AGENT_STATUS_LABEL[status]} · ${unreadLabel(unseen)}`
          : PULSE_AGENT_STATUS_LABEL[status]
      }
      aria-label={unseen ? `${label}, ${unreadLabel(unseen)}` : label}
      aria-current={active ? "true" : undefined}
      data-compact-rail-mono
      onClick={onClick}
      className={`relative grid size-8 shrink-0 place-items-center rounded-md active:scale-[0.97] ${
        active
          ? "bg-selection"
          : "opacity-65 hover:bg-content/10 hover:opacity-100"
      }`}
    >
      <PulseAgentRailMascot name={mascot} color={color} status={status} />
      {unseen ? (
        <span
          aria-hidden
          data-pulse-unread={unseen}
          className="absolute -right-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-background-base px-0.5 text-[9px] font-medium tabular-nums leading-none text-content/80 ring-1 ring-content/15"
        >
          {unreadBadge(unseen)}
        </span>
      ) : null}
    </button>
  );
}

function CompactRailAction({
  label,
  shortcut,
  tooltip = true,
  tipLabel = label,
  diff,
  icon: Icon,
  tab = false,
  active = false,
  dot = false,
  onClick,
  onOpenContextMenu,
}: {
  label: string;
  shortcut?: string;
  tooltip?: boolean;
  /** The tooltip's name, when the accessible label carries more. */
  tipLabel?: string;
  /** Colored +n -n beside the tooltip's name. */
  diff?: { additions: number; deletions: number };
  icon: typeof PanelLeft;
  tab?: boolean;
  active?: boolean;
  dot?: boolean;
  onClick?: () => void;
  onOpenContextMenu?: (x: number, y: number) => void;
}) {
  return (
    <button
      type="button"
      role={tab ? "tab" : undefined}
      data-rail-tip={tooltip ? tipLabel : undefined}
      data-rail-tip-detail={tooltip ? shortcut : undefined}
      data-rail-tip-additions={
        tooltip && diff?.additions ? diff.additions : undefined
      }
      data-rail-tip-deletions={
        tooltip && diff?.deletions ? diff.deletions : undefined
      }
      aria-label={shortcut ? `${label} (${shortcut})` : label}
      aria-selected={tab ? active : undefined}
      aria-pressed={tab ? undefined : active}
      disabled={!onClick}
      onClick={onClick}
      onContextMenu={
        onOpenContextMenu
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              onOpenContextMenu(event.clientX, event.clientY);
            }
          : undefined
      }
      onKeyDown={
        onOpenContextMenu
          ? (event) => {
              if (
                event.key !== "ContextMenu" &&
                !(event.shiftKey && event.key === "F10")
              )
                return;
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              const rect = event.currentTarget.getBoundingClientRect();
              onOpenContextMenu(rect.right, rect.top);
            }
          : undefined
      }
      className={`relative grid size-8 shrink-0 place-items-center rounded-md active:scale-[0.97] ${
        active
          ? "bg-selection text-content"
          : "text-content/50 hover:bg-content/10 hover:text-content"
      } disabled:cursor-default disabled:opacity-35`}
    >
      <Icon
        className={`size-4 ${dot ? "compact-rail-icon-with-dot" : ""}`}
        strokeWidth={1.75}
      />
      {dot ? (
        <span
          aria-hidden
          className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-accent"
        />
      ) : null}
    </button>
  );
}
