import { Chatting, FileScript, GitBranch, Inbox, PanelLeft, Plus, Search } from "../../../shared/ui/icons";
import type { IconComponent } from "../../../shared/ui/icons";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import type { RightPanelTab, SidebarTabId } from "../../../features/settings/model/appearance";
import { MOD } from "../../../platform/tauri/platform";
import type { SessionListDropTarget } from "../../../features/sessions/model/sessionFolders";
import { sameProjectPath } from "../../../features/projects/model/recents";
import { RailAction, RailSearch } from "../RailAction";
import { IconButton } from "../TitleBar";

export const MIN_WIDTH = 260;

/** The inset sidebar's one-line rows stay legible narrower. */
export const INSET_MIN_WIDTH = 200;

/** How close to the window's left edge the pointer peeks the sidebar out. */
export const PEEK_EDGE = 6;

/** Grace before a peek closes, so the pointer can cross a gap to the panel. */
export const PEEK_CLOSE_DELAY = 180;

/** An open menu, not a hover preview, which keeps a peek out. */
export const PEEK_HOLDING_MENU =
  "[data-popover-side]:not([role=tooltip]):not(:has([role=tooltip]))";

export const MAX_WIDTH = 560;

export const DEFAULT_WIDTH = 260;

export const REMINDERS_COLOR = "#f59e0b";

export type SidebarTab = SidebarTabId;

export const TAB_LABELS: Record<SidebarTab | RightPanelTab, string> = {
  sessions: "Sessions",
  inbox: "Inbox",
  files: "Explorer",
  changes: "Changes",
  graph: "History",
};

export const COMPACT_TAB_ICONS: Record<SidebarTab, typeof PanelLeft> = {
  sessions: Chatting,
  inbox: Inbox,
  files: FileScript,
  changes: GitBranch,
};

export function projectPathBusy(
  paths: Iterable<string> | undefined,
  cwd: string,
): boolean {
  if (!paths) return false;
  for (const path of paths) {
    if (sameProjectPath(path, cwd)) return true;
  }
  return false;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Which of the inset sidebar's date groups a session's last activity is in. */
export function sessionAgeLabel(updatedAt: number, now: number): string {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const startOfToday = today.getTime();
  if (updatedAt >= startOfToday) return "Today";
  if (updatedAt >= startOfToday - DAY_MS) return "Yesterday";
  if (updatedAt >= startOfToday - 6 * DAY_MS) return "Last 7 days";
  return "Older";
}

/** A quiet heading over a group in the inset sidebar, actions at its end. */
export function SidebarSectionLabel({
  label,
  children,
}: {
  label: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex h-7 shrink-0 items-center gap-1 px-2 text-[12px] font-medium text-content/50">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {/* Pulled out so a button's icon, not its padding, lines up with the
          rows' trailing edge (their padding and border). */}
      {children ? <span className="-mr-[5px] flex">{children}</span> : null}
    </div>
  );
}

type SidebarNavItem = {
  label: string;
  icon: IconComponent;
  shortcut?: string;
  active?: boolean;
  dot?: boolean;
  onClick: () => void;
  onOpenContextMenu?: (x: number, y: number) => void;
};

/** The inset sidebar's links to the app-wide views, under the project. */
export function SidebarNavList({
  search,
  items,
}: {
  /** The project rail's search field, above the links. */
  search?: { active: boolean; onClick: () => void };
  items: readonly (SidebarNavItem | false | undefined)[];
}) {
  const shown = items.filter((item): item is SidebarNavItem => !!item);
  if (!search && !shown.length) return null;
  return (
    <nav
      aria-label="Views"
      className="flex shrink-0 flex-col gap-px px-2 pb-3 pt-1"
    >
      {/* The project rail's search and rows, so the two layouts read the
          same. */}
      {search ? (
        <>
          <RailSearch
            label="Search"
            icon={Search}
            onClick={search.onClick}
            active={search.active}
            shortcut={`${MOD}K`}
            ariaLabel={`Search (${MOD}K)`}
          />
          <div className="mt-0.5" />
        </>
      ) : null}
      {shown.map(
        ({ label, icon, shortcut, active, dot, onClick, onOpenContextMenu }) => (
          <RailAction
            key={label}
            label={label}
            icon={icon}
            shortcut={shortcut}
            active={active}
            dot={dot}
            ariaLabel={dot ? `${label}, new items` : undefined}
            onClick={onClick}
            onOpenContextMenu={onOpenContextMenu}
          />
        ),
      )}
    </nav>
  );
}

export function WorkspaceTitleActions({
  onSearch,
  onNew,
}: {
  onSearch?: () => void;
  onNew?: () => void;
}) {
  if (!onSearch && !onNew) return null;
  return (
    <div
      className="flex shrink-0 items-center gap-0.5"
      data-tauri-drag-region="false"
    >
      {onSearch ? (
        <IconButton label={`Go to File (${MOD}P)`} onClick={onSearch}>
          <Search className="size-3.5" strokeWidth={1.75} />
        </IconButton>
      ) : null}
      {onNew ? (
        <IconButton label={`New session (${MOD}T)`} onClick={onNew}>
          <Plus className="size-3.5" strokeWidth={1.75} />
        </IconButton>
      ) : null}
    </div>
  );
}

export function SessionsHeaderButton({
  label,
  active = false,
  open = false,
  hasPopup = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  open?: boolean;
  hasPopup?: boolean;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-expanded={open}
      aria-haspopup={hasPopup ? "menu" : undefined}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onClick}
      className={`relative z-50 grid size-6 place-items-center rounded-md text-content/50 hover:bg-content/10 hover:text-content ${
        open || active ? "bg-selection text-content" : ""
      }`}
    >
      {children}
    </button>
  );
}

export function sessionListDropFromPoint(
  x: number,
  y: number,
  draggedId: string,
): SessionListDropTarget | null {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  if (el.closest("[data-reminder-sessions]")) return null;
  const card = el.closest("[data-session-card]") as HTMLElement | null;
  const cardId = card?.dataset.sessionCard;
  if (cardId === draggedId) return null;
  const folder = el.closest("[data-session-folder]") as HTMLElement | null;
  const folderId = folder?.dataset.sessionFolder;
  if (folderId && cardId && card && folder.contains(card)) {
    return { kind: "folder", id: folderId };
  }
  if (cardId) return { kind: "session", id: cardId };
  if (folderId) return { kind: "folder", id: folderId };
  return null;
}

export function formatGitLabel(repo?: string, branch?: string): string {
  if (repo && branch) return `${repo}/${branch}`;
  return branch || repo || "";
}

export function formatRelative(value: number, now: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  const seconds = Math.max(0, Math.round((now - value) / 1000));
  if (seconds < 60) return "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours}h ${rest}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
    }).format(new Date(value));
  } catch {
    return "";
  }
}
