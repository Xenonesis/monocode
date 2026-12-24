import { CheckCheck, Inbox, ListBullet, ListFilter, LoaderCircle, PanelLeft, Plus, RefreshCw, Search } from "../../../shared/ui/icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { InboxFiltersMenu, INBOX_FILTER_MENU_WIDTH } from "./InboxFiltersMenu";
import { InboxConnectMenu } from "./InboxConnectMenu";
import { OverlayNav } from "../../../app/shell/TitleBar";
import { WindowControls } from "../../../app/shell/WindowControls";
import { useDragResize } from "../../../shared/hooks/useDragResize";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { githubStatus, githubWorkItem, inboxItemKey, inboxListIsFresh, inboxProjectsForRail, listInboxItems, peekInboxList } from "../model/githubTasks";
import type { InboxItem, InboxProviderErrors, InboxQuery } from "../model/githubTasks";
import { applyInboxFilters, connectableInboxSources, hasActiveInboxFilters, loadInboxConnections, linearProjectOptions, inboxFetchState, loadInboxFilters, loadInboxSource, pruneInboxFilters, saveInboxFilters, resolveInboxSource, saveInboxConnections, saveInboxSource, visibleInboxSources, INBOX_SOURCE_LABELS, isTrackerSource } from "../model/inboxFilters";
import type { ConnectableInboxSource, InboxFilters, InboxSource } from "../model/inboxFilters";
import { projectKey, projectName } from "../../../shared/lib/paths";
import { inProjectScope } from "../../projects/model/projectScope";
import { IS_MAC } from "../../../platform/tauri/platform";
import { sameProjectPath } from "../../projects/model/recents";
import type { RecentProject } from "../../projects/model/recents";
import type { LinkedWorkItem } from "../../sessions/model/session";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import { inboxItemMatchesLinkedWorkItem, linkedWorkItemInboxKey, relatedSessionsForInboxItem } from "../../sessions/model/sessionWorkItem";
import { loadNotes, NOTES_CHANGED_EVENT } from "../../notes/notes";
import type { Note } from "../../notes/notes";
import { listBoardState, loadInboxViewMode, saveInboxViewMode, setBoardStateColumn } from "../model/kanbanBoard";
import type { BoardCard, BoardColumnId, BoardItemState, BoardLiveSessionInfo, InboxViewMode } from "../model/kanbanBoard";
import { KanbanBoardView } from "./KanbanBoardView";
import { isInboxEntryUnseen, markInboxItemSeen, markInboxItemsSeen, rememberInboxItems, useInboxSeenTick } from "../model/inboxSeen";
import { LIST_PAGE_SIZE, listWindowSize } from "../../../shared/lib/listWindow";
import { LINEAR_CHANGE_EVENT, linearConnected, listLinearTeams, loadHiddenLinearTeamIds, saveHiddenLinearTeamIds } from "../model/linear";
import type { LinearTeam } from "../model/linear";
import { JIRA_CHANGE_EVENT, jiraConnected, listJiraProjects, loadHiddenJiraProjectIds, saveHiddenJiraProjectIds } from "../model/jira";
import type { JiraProject } from "../model/jira";
import { GITLAB_CHANGE_EVENT, gitlabConnected } from "../model/gitlab";
import { AZUREDEVOPS_CHANGE_EVENT, azureDevOpsConnected } from "../model/azureDevOps";
import { loadTabGroupColors, loadTabGroupCustomColors, loadTabGroupMascots, resolveTabGroupColor, resolveTabGroupLogo, resolveTabGroupMascot } from "../../workspace/model/tabGroups";
import { InboxDiscussionPanel } from "./InboxDiscussionPanel";
import type { InboxSessionPortal } from "./InboxDiscussionPanel";
import { inboxAskKey } from "../model/inboxAsk";
import { InboxSourceTab, inboxProjectOptions, peekInboxForRail } from "./InboxPrimitives";
import type { CiRepairProps } from "./InboxPrimitives";
import { InboxCard } from "./InboxCard";
import { InboxDetailBody } from "./InboxDetail";

export { LinkedWorkItemPanel } from "./LinkedWorkItemPanel";
export { GithubPrActions } from "./GithubPrActions";
export { InboxDetail } from "./InboxDetail";
export { inboxStatusMark, inboxShowsFullFileDiff } from "./InboxCard";
export { LINKED_PANEL_MIN_WIDTH, LINKED_PANEL_DEFAULT_WIDTH } from "./InboxPrimitives";

const MIN_WIDTH = 240;

const MAX_WIDTH = 420;

const DEFAULT_WIDTH = 280;

let rememberedWidth = DEFAULT_WIDTH;


type Props = {
  tabbed?: boolean;
  active?: boolean;
  onAsk: (item: InboxItem) => Promise<string>;
  onAskRestart: (item: InboxItem) => Promise<string>;
  onAskMount: (portal: InboxSessionPortal | null) => void;
  cwd: string;
  /** Shows only this project's items, plus ones not tied to any project. */
  scopeProject?: string;
  recents: RecentProject[];
  besideRail?: boolean;
  compactRail?: boolean;
  onClose?: () => void;
  onToggleSidebar?: () => void;
  onStart?: (item: InboxItem, body?: string) => void | Promise<void>;
  repairSessions?: CiRepairProps["repairSessions"];
  onRepairChecks?: CiRepairProps["onRepairChecks"];
  sessions?: readonly SessionSummary[];
  liveSessions?: readonly BoardLiveSessionInfo[];
  onStartBoardAgent?: (
    card: BoardCard,
    options: { useWorktree: boolean },
  ) => Promise<void> | void;
  onOpenNote?: (note: Note) => void;
  onOpenSession?: (sessionId: string) => void | Promise<void>;
  /** Session-card destination to reveal after the Inbox list loads. */
  target?: LinkedWorkItem | null;
  /** Opens Settings on the card where the given source is connected. */
  onOpenIntegrations: (source: ConnectableInboxSource) => void;
};

export function InboxView({
  tabbed = false,
  active = true,
  onAsk,
  onAskRestart,
  onAskMount,
  cwd,
  scopeProject,
  recents,
  besideRail = false,
  compactRail = false,
  onClose,
  onToggleSidebar,
  onStart,
  repairSessions,
  onRepairChecks,
  sessions = [],
  liveSessions = [],
  onStartBoardAgent,
  onOpenNote,
  onOpenSession,
  target = null,
  onOpenIntegrations,
}: Props) {
  const [discussionOpen, setDiscussionOpen] = useState(false);
  const [viewMode, setViewMode] = useState<InboxViewMode>(loadInboxViewMode);
  const [boardNotes, setBoardNotes] = useState<Note[]>([]);
  const [boardStates, setBoardStates] = useState<BoardItemState[]>([]);
  const listLock = useLockOverscroll<HTMLDivElement>();
  const listScrollRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLLIElement>(null);
  const [listLimit, setListLimit] = useState(LIST_PAGE_SIZE);
  const setListScrollRef = useCallback(
    (element: HTMLDivElement | null) => {
      listLock(element);
      listScrollRef.current = element;
    },
    [listLock],
  );
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const logos = useTabGroupLogos();
  const [groupMascots] = useState(loadTabGroupMascots);
  const [groupColors] = useState(loadTabGroupColors);
  const [groupCustomColors] = useState(loadTabGroupCustomColors);

  const [searchInput, setSearchInput] = useState("");
  const [items, setItems] = useState<InboxItem[]>(
    () => peekInboxForRail(recents, cwd)?.items ?? [],
  );
  const [loading, setLoading] = useState(
    () => peekInboxForRail(recents, cwd) == null,
  );
  const [revalidating, setRevalidating] = useState(false);
  const [readStatusError, setReadStatusError] = useState<string | null>(null);
  const [providerErrors, setProviderErrors] = useState<InboxProviderErrors>(
    () => peekInboxForRail(recents, cwd)?.errors ?? {},
  );
  const [refresh, setRefresh] = useState(0);
  const targetSelectionKey = target ? linkedWorkItemInboxKey(target) : null;
  const [selectedKey, setSelectedKey] = useState<string | null>(
    targetSelectionKey,
  );
  const [targetItem, setTargetItem] = useState<InboxItem | null>(null);
  const [filters, setFilters] = useState(loadInboxFilters);
  const [connections, setConnections] = useState(loadInboxConnections);
  const [source, setSource] = useState(() =>
    resolveInboxSource(loadInboxSource(), connections),
  );
  const [connectMenuOpen, setConnectMenuOpen] = useState(false);
  const connectButtonRef = useRef<HTMLButtonElement | null>(null);
  const [filterMenu, setFilterMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [linearHiddenTeamIds, setLinearHiddenTeamIds] = useState(
    loadHiddenLinearTeamIds,
  );
  const [linearTeams, setLinearTeams] = useState<LinearTeam[]>([]);
  const [jiraHiddenProjectIds, setJiraHiddenProjectIds] = useState(
    loadHiddenJiraProjectIds,
  );
  const [jiraProjects, setJiraProjects] = useState<JiraProject[]>([]);
  const prevRefresh = useRef(refresh);

  // Fetches still cover every project, sharing the background poll's cache,
  // so switching projects is instant; a scoped Inbox only shows its own.
  const projects = useMemo(
    () => inboxProjectsForRail(recents, cwd),
    [cwd, recents],
  );
  const shownProjects = useMemo(
    () =>
      scopeProject
        ? projects.filter((project) =>
            sameProjectPath(project.path, scopeProject),
          )
        : projects,
    [projects, scopeProject],
  );
  const scopedItems = useMemo(
    () =>
      scopeProject
        ? items.filter((item) => inProjectScope(item.projectPath, scopeProject))
        : items,
    [items, scopeProject],
  );
  const projectOptions = useMemo(
    () => inboxProjectOptions(shownProjects, logos),
    [logos, shownProjects],
  );
  const linearProjects = useMemo(
    () => linearProjectOptions(scopedItems),
    [scopedItems],
  );
  const activeFilters = useMemo(
    () =>
      pruneInboxFilters(
        filters,
        shownProjects.map((project) => project.path),
      ),
    [filters, shownProjects],
  );
  const filtersActive = hasActiveInboxFilters(
    activeFilters,
    source,
    linearHiddenTeamIds,
    jiraHiddenProjectIds,
  );
  const fetchState = inboxFetchState(activeFilters);
  const fetchQuery = useMemo<InboxQuery>(
    () => ({
      assignedToMe: activeFilters.assignedToMe,
      state: fetchState,
      search: "",
      linearHiddenTeamIds,
      jiraHiddenProjectIds,
    }),
    [
      activeFilters.assignedToMe,
      fetchState,
      linearHiddenTeamIds,
      jiraHiddenProjectIds,
    ],
  );

  const resize = useDragResize({
    min: MIN_WIDTH,
    max: () => Math.min(MAX_WIDTH, Math.round(window.innerWidth * 0.5)),
    defaultWidth: DEFAULT_WIDTH,
    initial: rememberedWidth,
    onCommit: (width) => {
      rememberedWidth = width;
    },
  });

  useEffect(() => {
    if (!target) return;
    setSource("github");
    setSearchInput("");
  }, [target]);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (filterMenu) {
        setFilterMenu(null);
        return;
      }
      if (connectMenuOpen) {
        setConnectMenuOpen(false);
        return;
      }
      onCloseRef.current?.();
    };
    window.addEventListener("keydown", onKey, false);
    return () => window.removeEventListener("keydown", onKey, false);
  }, [active, connectMenuOpen, filterMenu]);

  useEffect(() => {
    const onChange = () => {
      setLinearHiddenTeamIds(loadHiddenLinearTeamIds());
      setRefresh((value) => value + 1);
    };
    window.addEventListener(LINEAR_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(LINEAR_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => {
    const onChange = () => {
      setJiraHiddenProjectIds(loadHiddenJiraProjectIds());
      setRefresh((value) => value + 1);
    };
    window.addEventListener(JIRA_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(JIRA_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!active || viewMode !== "board") return;
    let cancelled = false;
    void loadNotes().then((loaded) => {
      if (!cancelled) setBoardNotes(loaded);
    });
    void listBoardState(scopeProject).then((states) => {
      if (!cancelled) setBoardStates(states);
    });
    const onNotesChanged = () => {
      void loadNotes(true).then((loaded) => {
        if (!cancelled) setBoardNotes(loaded);
      });
    };
    window.addEventListener(NOTES_CHANGED_EVENT, onNotesChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(NOTES_CHANGED_EVENT, onNotesChanged);
    };
  }, [active, viewMode, scopeProject, refresh]);

  useEffect(() => {
    const onChange = () => setRefresh((value) => value + 1);
    window.addEventListener(GITLAB_CHANGE_EVENT, onChange);
    window.addEventListener(AZUREDEVOPS_CHANGE_EVENT, onChange);
    return () => {
      window.removeEventListener(GITLAB_CHANGE_EVENT, onChange);
      window.removeEventListener(AZUREDEVOPS_CHANGE_EVENT, onChange);
    };
  }, []);

  // The mount read does the real work: opening Settings unmounts this view, so
  // a token set there lands on the way back in. Reads can also overlap, and
  // only the newest may write, or a slow earlier answer restores a stale one.
  useEffect(() => {
    let cancelled = false;
    let latest = 0;
    const read = () => {
      const generation = ++latest;
      void Promise.allSettled([
        githubStatus(),
        linearConnected(),
        jiraConnected(),
        gitlabConnected(),
        azureDevOpsConnected(),
      ]).then(([github, linear, jira, gitlab, azuredevops]) => {
        if (cancelled || generation !== latest) return;
        setConnections((prev) => ({
          github:
            github.status === "fulfilled"
              ? github.value.connected
              : prev.github,
          linear:
            linear.status === "fulfilled"
              ? linear.value.connected
              : prev.linear,
          jira: jira.status === "fulfilled" ? jira.value.connected : prev.jira,
          gitlab:
            gitlab.status === "fulfilled"
              ? gitlab.value.connected
              : prev.gitlab,
          azuredevops:
            azuredevops.status === "fulfilled"
              ? azuredevops.value.connected
              : prev.azuredevops,
        }));
      });
    };
    read();
    window.addEventListener(LINEAR_CHANGE_EVENT, read);
    window.addEventListener(JIRA_CHANGE_EVENT, read);
    window.addEventListener(GITLAB_CHANGE_EVENT, read);
    window.addEventListener(AZUREDEVOPS_CHANGE_EVENT, read);
    return () => {
      cancelled = true;
      window.removeEventListener(LINEAR_CHANGE_EVENT, read);
      window.removeEventListener(JIRA_CHANGE_EVENT, read);
      window.removeEventListener(GITLAB_CHANGE_EVENT, read);
      window.removeEventListener(AZUREDEVOPS_CHANGE_EVENT, read);
    };
  }, []);

  useEffect(() => {
    saveInboxConnections(connections);
  }, [connections]);

  // The initial source is resolved against cached status, so storage can still
  // name a provider this view has already fallen back from.
  useEffect(() => {
    saveInboxSource(source);
    // Mount only: the temporary switch to GitHub for a linked target must not
    // be persisted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Disconnecting can pull the tab out from under the current selection.
  useEffect(() => {
    const next = resolveInboxSource(source, connections);
    if (next === source) return;
    setSource(next);
    saveInboxSource(next);
  }, [connections, source]);

  const visibleSources = visibleInboxSources(connections);
  const connectableSources = connectableInboxSources(connections);
  const sourceAvailable = visibleSources.includes(source);
  const noSourcesConnected = visibleSources.length === 0;

  // The roster has to come from Linear, not from the fetched issues: hiding a
  // team drops its issues, so a derived list could never offer it back.
  useEffect(() => {
    if (source !== "linear") return;
    let cancelled = false;
    void listLinearTeams()
      .then((teams) => {
        if (!cancelled) setLinearTeams(teams);
      })
      .catch(() => {
        if (!cancelled) setLinearTeams([]);
      });
    return () => {
      cancelled = true;
    };
  }, [source, linearHiddenTeamIds]);

  // Same for Jira: hidden projects are excluded from the fetch itself.
  useEffect(() => {
    if (source !== "jira") return;
    let cancelled = false;
    void listJiraProjects()
      .then((next) => {
        if (!cancelled) setJiraProjects(next);
      })
      .catch(() => {
        if (!cancelled) setJiraProjects([]);
      });
    return () => {
      cancelled = true;
    };
  }, [source, jiraHiddenProjectIds]);

  useEffect(() => {
    const force = refresh !== prevRefresh.current;
    prevRefresh.current = refresh;
    const cached = peekInboxList(projects, fetchQuery);
    if (cached) {
      setItems(cached.items);
      setProviderErrors(cached.errors);
      setLoading(false);
    }
    if (!force && cached && inboxListIsFresh(projects, fetchQuery)) {
      return;
    }

    let cancelled = false;
    if (cached) setRevalidating(true);
    else {
      setLoading(true);
      setProviderErrors({});
    }
    void listInboxItems(projects, fetchQuery, { force })
      .then((next) => {
        if (cancelled) return;
        setItems(next.items);
        setProviderErrors(next.errors);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (cached) return;
        setItems([]);
        const message = err instanceof Error ? err.message : String(err);
        setProviderErrors({
          github: message,
          linear: message,
          jira: message,
          gitlab: message,
          azuredevops: message,
        });
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
        setRevalidating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fetchQuery, projects, refresh]);

  useEffect(() => {
    if (
      !target ||
      items.some((item) => inboxItemMatchesLinkedWorkItem(item, target))
    ) {
      return;
    }
    let cancelled = false;
    void githubWorkItem(cwd, target.repo, target.kind, target.number)
      .then((item) => {
        if (cancelled) return;
        setTargetItem({
          ...item,
          projectPath: cwd,
          provider: "github",
        });
      })
      .catch(() => {
        // The normal Inbox remains usable when an exact lookup is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [cwd, items, target, targetSelectionKey]);

  const visibleItems = useMemo(() => {
    if (!sourceAvailable) return [];
    const visible = applyInboxFilters(
      scopedItems,
      activeFilters,
      searchInput,
      Date.now(),
      source,
    );
    if (!target || source !== "github") return visible;
    const targeted =
      items.find((item) => inboxItemMatchesLinkedWorkItem(item, target)) ??
      (targetItem && inboxItemMatchesLinkedWorkItem(targetItem, target)
        ? targetItem
        : null);
    if (!targeted || visible.includes(targeted)) return visible;
    return [targeted, ...visible];
  }, [
    activeFilters,
    items,
    scopedItems,
    searchInput,
    source,
    sourceAvailable,
    target,
    targetItem,
  ]);

  const inboxSeenTick = useInboxSeenTick();
  useEffect(() => {
    rememberInboxItems(
      items.map((item) => ({
        key: inboxItemKey(item),
        updatedAt: item.updatedAt,
        projectPath: item.projectPath,
      })),
    );
  }, [items]);
  const sourceEntries = useMemo(
    () =>
      sourceAvailable
        ? scopedItems
            .filter((item) => item.provider === source)
            .map((item) => ({
              key: inboxItemKey(item),
              updatedAt: item.updatedAt,
            }))
        : [],
    [scopedItems, source, sourceAvailable],
  );
  const sourceHasUnseen = useMemo(
    () => sourceEntries.some(isInboxEntryUnseen),
    [inboxSeenTick, sourceEntries],
  );

  const searchNarrowed = searchInput.trim().length > 0;
  const narrowedByUser = searchNarrowed || filtersActive;
  const sourceError = providerErrors[source] ?? null;

  const selectedByKey = visibleItems.find(
    (item) => inboxItemKey(item) === selectedKey,
  );
  const waitingForTarget =
    !!targetSelectionKey && selectedKey === targetSelectionKey;
  const selected =
    selectedByKey ?? (waitingForTarget ? null : visibleItems[0]) ?? null;
  const updateInboxItem = useCallback((next: InboxItem) => {
    const key = inboxItemKey(next);
    setItems((current) =>
      current.map((entry) => (inboxItemKey(entry) === key ? next : entry)),
    );
    setTargetItem((current) =>
      current && inboxItemKey(current) === key ? next : current,
    );
  }, []);
  const shownItemCount = listWindowSize(visibleItems.length, listLimit);
  const shownItems = visibleItems.slice(0, shownItemCount);
  const hasMoreItems = shownItemCount < visibleItems.length;

  useEffect(() => {
    setListLimit(LIST_PAGE_SIZE);
    const scroller = listScrollRef.current;
    if (scroller) scroller.scrollTop = 0;
  }, [
    activeFilters,
    jiraHiddenProjectIds,
    linearHiddenTeamIds,
    searchInput,
    source,
  ]);

  useEffect(() => {
    if (!hasMoreItems) return;
    const sentinel = loadMoreRef.current;
    const root = listScrollRef.current;
    if (!sentinel || !root) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setListLimit((current) => current + LIST_PAGE_SIZE);
      },
      { root, rootMargin: "240px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreItems, shownItemCount]);

  useEffect(() => {
    if (!selected) {
      if (!targetSelectionKey) setSelectedKey(null);
      return;
    }
    const key = inboxItemKey(selected);
    // Keep waiting while the exact cache-miss lookup loads. Otherwise the
    // current list's first row replaces the requested key.
    if (
      targetSelectionKey &&
      selectedKey === targetSelectionKey &&
      key !== targetSelectionKey
    ) {
      return;
    }
    if (key !== selectedKey) setSelectedKey(key);
  }, [selected, selectedKey, targetSelectionKey]);

  const onFiltersChange = (next: InboxFilters) => {
    const pruned = pruneInboxFilters(
      next,
      projects.map((project) => project.path),
    );
    setFilters(pruned);
    saveInboxFilters(pruned);
  };

  const onSourceChange = (next: InboxSource) => {
    setSource(next);
    saveInboxSource(next);
  };

  const onViewModeChange = (next: InboxViewMode) => {
    setViewMode(next);
    saveInboxViewMode(next);
  };

  const onMoveBoardColumn = async (
    card: BoardCard,
    column: BoardColumnId,
  ) => {
    const optimistic: BoardItemState = {
      itemKey: card.itemKey,
      source: card.source,
      projectId: card.projectPath,
      boardColumn: column,
      sessionId: card.boardState?.sessionId ?? card.linkedSession?.id,
      worktreeCwd: card.worktreeCwd,
      updatedAt: Date.now(),
    };
    setBoardStates((prev) => {
      const rest = prev.filter((entry) => entry.itemKey !== card.itemKey);
      return [optimistic, ...rest];
    });
    try {
      const saved = await setBoardStateColumn({
        itemKey: card.itemKey,
        source: card.source,
        projectId: card.projectPath,
        boardColumn: column,
      });
      if (saved) {
        setBoardStates((prev) => {
          const rest = prev.filter((entry) => entry.itemKey !== saved.itemKey);
          return [saved, ...rest];
        });
      }
    } catch {
      // Keep optimistic state if backend persistence is unavailable.
    }
  };

  const handleStartBoardAgent = async (
    card: BoardCard,
    options: { useWorktree: boolean },
  ) => {
    if (onStartBoardAgent) {
      await onStartBoardAgent(card, options);
      const states = await listBoardState(scopeProject);
      setBoardStates(states);
      return;
    }
    if (card.inboxItem && onStart) {
      await onStart(card.inboxItem);
    }
  };

  const handleInspectBoardCard = (card: BoardCard) => {
    if (card.kind === "inbox") {
      setSelectedKey(card.itemKey);
      onViewModeChange("list");
      return;
    }
    if (card.note && onOpenNote) {
      onOpenNote(card.note);
    }
  };

  const viewModeToggle = (
    <div
      role="group"
      aria-label="Inbox view mode"
      className="flex shrink-0 items-center rounded-md border border-stroke p-0.5"
    >
      <button
        type="button"
        aria-pressed={viewMode === "list"}
        onClick={() => onViewModeChange("list")}
        title="List view"
        className={`flex h-5 items-center gap-1 rounded px-1.5 text-[11px] leading-none transition-colors ${
          viewMode === "list"
            ? "bg-selection text-content"
            : "text-content/50 hover:text-content"
        }`}
      >
        <ListBullet className="size-3 shrink-0" strokeWidth={1.75} />
        <span>List</span>
      </button>
      <button
        type="button"
        aria-pressed={viewMode === "board"}
        onClick={() => onViewModeChange("board")}
        title="Kanban board view"
        className={`flex h-5 items-center gap-1 rounded px-1.5 text-[11px] leading-none transition-colors ${
          viewMode === "board"
            ? "bg-selection text-content"
            : "text-content/50 hover:text-content"
        }`}
      >
        <PanelLeft className="size-3 shrink-0" strokeWidth={1.75} />
        <span>Board</span>
      </button>
    </div>
  );

  const onFilterButtonClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (filterMenu) {
      setFilterMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setFilterMenu({
      x: rect.right - INBOX_FILTER_MENU_WIDTH,
      y: rect.bottom + 2,
    });
  };

  const list = (
    <div
      ref={resize.setPaneRef}
      className="relative flex h-full min-h-0 shrink-0 flex-col border-r border-stroke"
    >
      <div className="flex h-9 shrink-0 items-center gap-px border-b border-stroke px-2">
        {visibleSources.length > 0 ? (
          <div
            role="tablist"
            aria-label="Inbox source"
            className="flex min-w-0 basis-0 items-center gap-px"
            style={{ flexGrow: visibleSources.length }}
          >
            {visibleSources.map((option) => (
              <InboxSourceTab
                key={option}
                source={option}
                selected={source === option}
                onSelect={onSourceChange}
              />
            ))}
          </div>
        ) : null}
        {connectableSources.length > 0 ? (
          <button
            ref={connectButtonRef}
            type="button"
            aria-label="Connect an inbox source"
            aria-haspopup="menu"
            aria-expanded={connectMenuOpen}
            title="Connect an inbox source"
            onClick={() => setConnectMenuOpen((open) => !open)}
            className={`flex h-6 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-[12px] leading-none ${
              connectMenuOpen
                ? "bg-selection text-content"
                : "text-content/40 hover:bg-content/5 hover:text-content"
            }`}
          >
            <Plus className="size-3.5 shrink-0" strokeWidth={1.75} />
            <span className="min-w-0 truncate">Add connection</span>
          </button>
        ) : null}
        <div className="ml-auto shrink-0 pl-1">{viewModeToggle}</div>
      </div>
      {noSourcesConnected ? null : (
        <div className="flex h-9 shrink-0 items-center gap-1 border-b border-stroke px-2">
          <div className="relative flex h-7 min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute left-2 size-3 shrink-0 opacity-50" />
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Filter inbox"
              aria-label="Filter inbox"
              spellCheck={false}
              autoComplete="off"
              className="h-7 w-full rounded-md bg-transparent pl-7 pr-2 text-[12px] text-content outline-none placeholder:text-content/40"
            />
          </div>
          <button
            type="button"
            title="Filter inbox"
            aria-label="Filter inbox"
            aria-expanded={!!filterMenu}
            aria-haspopup="menu"
            onClick={onFilterButtonClick}
            className={`grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content ${
              filterMenu || filtersActive ? "bg-selection text-content" : ""
            }`}
          >
            <ListFilter className="size-3" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            title="Mark all as read"
            aria-label="Mark all as read"
            disabled={!sourceHasUnseen}
            onClick={() =>
              setReadStatusError(
                markInboxItemsSeen(sourceEntries)
                  ? null
                  : "Could not save read status. Please try again.",
              )
            }
            className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-content/45"
          >
            <CheckCheck className="size-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            aria-label="Refresh"
            onClick={() => setRefresh((value) => value + 1)}
            className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content"
          >
            {loading || revalidating ? (
              <LoaderCircle
                className="size-3.5 animate-spin"
                strokeWidth={1.75}
              />
            ) : (
              <RefreshCw className="size-3.5" strokeWidth={1.75} />
            )}
          </button>
        </div>
      )}
      {readStatusError ? (
        <p role="alert" className="px-3 py-2 text-xs text-red-400">
          {readStatusError}
        </p>
      ) : null}
      <div
        ref={setListScrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-none"
      >
        {noSourcesConnected ? (
          <p className="px-3 py-3 text-[12px] text-content/50">
            Add a connection to start using the Inbox.
          </p>
        ) : sourceError && visibleItems.length === 0 ? (
          <p className="px-3 py-2 text-[12px] text-content/50">{sourceError}</p>
        ) : loading && items.length === 0 ? (
          <div className="flex justify-center py-10 text-content/40">
            <LoaderCircle className="size-4 animate-spin" strokeWidth={1.75} />
          </div>
        ) : visibleItems.length === 0 ? (
          <p className="px-3 py-2 text-[12px] text-content/50">
            {narrowedByUser
              ? searchNarrowed
                ? isTrackerSource(source)
                  ? `No matching ${INBOX_SOURCE_LABELS[source]} issues`
                  : source === "gitlab"
                    ? "No matching issues or merge requests"
                    : "No matching issues or pull requests"
                : isTrackerSource(source)
                  ? `No ${INBOX_SOURCE_LABELS[source]} issues match these filters`
                  : source === "gitlab" || source === "azuredevops"
                    ? activeFilters.assignedToMe
                      ? "Nothing needs your attention"
                      : source === "gitlab"
                        ? "No GitLab items match these filters"
                        : "No ADO items match these filters"
                    : "No issues or pull requests match these filters"
              : isTrackerSource(source)
                ? `No ${INBOX_SOURCE_LABELS[source]} issues`
                : source === "gitlab"
                  ? projects.length === 0
                    ? "Open a project to fill the inbox"
                    : "No matching issues or merge requests"
                  : projects.length === 0
                    ? "Open a project to fill the inbox"
                    : "No matching issues or pull requests"}
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5 p-1.5">
            {shownItems.map((item) => {
              const key = inboxItemKey(item);
              const projectId = projectKey(item.projectPath);
              const relatedSessions = relatedSessionsForInboxItem(
                item,
                sessions,
              );
              return (
                <li key={key}>
                  <InboxCard
                    item={item}
                    active={selected != null && key === inboxItemKey(selected)}
                    logoPath={resolveTabGroupLogo(projectId, logos)}
                    mascotName={resolveTabGroupMascot(projectId, groupMascots)}
                    mascotColor={resolveTabGroupColor(
                      projectId,
                      groupColors,
                      groupCustomColors,
                      projectName(item.projectPath),
                    )}
                    relatedSessionCount={relatedSessions.length}
                    onSelect={() => {
                      markInboxItemSeen({
                        key,
                        updatedAt: item.updatedAt,
                      });
                      setSelectedKey(key);
                    }}
                  />
                </li>
              );
            })}
            {hasMoreItems ? (
              <li ref={loadMoreRef} aria-hidden className="h-px list-none" />
            ) : null}
          </ul>
        )}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize inbox list"
        className={`absolute inset-y-0 -right-px z-10 w-1.5 cursor-col-resize touch-none ${
          resize.dragging ? "bg-content/15" : "hover:bg-content/10"
        }`}
        onPointerDown={resize.onPointerDown}
        onDoubleClick={resize.onDoubleClick}
      />
    </div>
  );

  const filtersPortal = filterMenu ? (
    <InboxFiltersMenu
      x={filterMenu.x}
      y={filterMenu.y}
      projects={projectOptions}
      linearProjects={linearProjects}
      linearTeams={linearTeams}
      hiddenLinearTeamIds={linearHiddenTeamIds}
      jiraProjects={jiraProjects}
      hiddenJiraProjectIds={jiraHiddenProjectIds}
      source={source}
      filters={activeFilters}
      onChange={onFiltersChange}
      onLinearTeamsChange={saveHiddenLinearTeamIds}
      onJiraProjectsChange={saveHiddenJiraProjectIds}
      onClose={() => setFilterMenu(null)}
    />
  ) : null;

  const connectPortal =
    connectMenuOpen && connectableSources.length > 0 ? (
      <InboxConnectMenu
        anchor={connectButtonRef}
        sources={connectableSources}
        onConnect={onOpenIntegrations}
        onClose={() => setConnectMenuOpen(false)}
      />
    ) : null;

  return (
    <div
      role="region"
      aria-label="Inbox"
      data-app-inbox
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
            <Inbox
              className="size-3.5 shrink-0 text-content/45"
              strokeWidth={1.75}
            />
            <span className="min-w-0 truncate text-content">Inbox</span>
          </div>
          {IS_MAC ? null : <WindowControls />}
        </div>
      ) : null}

      {viewMode === "board" ? (
        <KanbanBoardView
          inboxItems={items}
          notes={boardNotes}
          boardStates={boardStates}
          liveSessions={liveSessions}
          relatedSummaries={sessions}
          scopeProject={scopeProject}
          searchInput={searchInput}
          onSearchChange={setSearchInput}
          onMoveColumn={onMoveBoardColumn}
          onStartAgent={handleStartBoardAgent}
          onOpenSession={onOpenSession}
          onInspectCard={handleInspectBoardCard}
          onRefresh={() => setRefresh((value) => value + 1)}
          loading={loading || revalidating}
          viewModeToggle={viewModeToggle}
        />
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1">
          {list}
          <div className="relative flex min-h-0 min-w-0 flex-1">
            <div className="min-h-0 min-w-0 flex-1">
              <InboxDetailBody
                item={selected}
                cwd={cwd}
                projects={projectOptions}
                revision={refresh}
                relatedSessions={
                  selected ? relatedSessionsForInboxItem(selected, sessions) : []
                }
                onDiscuss={() => setDiscussionOpen(true)}
                onStart={onStart}
                repairSessions={repairSessions}
                onRepairChecks={onRepairChecks}
                onOpenSession={onOpenSession}
                onItemChange={updateInboxItem}
              />
            </div>
            {discussionOpen && selected ? (
              <InboxDiscussionPanel
                onOpen={onAsk}
                onRestart={onAskRestart}
                onMount={onAskMount}
                key={inboxAskKey(selected)}
                item={selected}
                onClose={() => setDiscussionOpen(false)}
              />
            ) : null}
          </div>
        </div>
      )}
      {filtersPortal}
      {connectPortal}
    </div>
  );
}
