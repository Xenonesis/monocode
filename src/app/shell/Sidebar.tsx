import { inWorktreeFocus, useWorktreeFocus } from "../../features/source-control/model/worktreeFocus";
import type { WorktreeFocus } from "../../features/source-control/model/worktreeFocus";
import { SidebarWorktreeSwitcher } from "../../features/source-control/ui/SidebarWorktreeSwitcher";
import type { ProjectMenuFlyout } from "../../features/source-control/ui/SidebarWorktreeSwitcher";
import { CurrentProjectIcon, useProjectLabel } from "../../features/projects/ui/CurrentProjectIcon";
import { Clock, Inbox, ListFilter, Pin, Plus, Search, Settings, StickyNote, Zap } from "../../shared/ui/icons";
import { createPortal } from "react-dom";
import { useProjectSwipe } from "./useProjectSwipe";
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { loadSidebarTabOrder, saveSidebarTabOrder, loadRightPanelTabOrder, saveRightPanelTabOrder } from "../../features/settings/model/appearance";
import type { RightPanelTab, SidebarTabId } from "../../features/settings/model/appearance";
import type { GitFileDiffKind, GitHistoryCommit } from "../../platform/tauri/fs";
import { MOD } from "../../platform/tauri/platform";
import { useTrafficLightsVisible } from "../../platform/tauri/useTrafficLightsVisible";
import { copyText } from "../../platform/tauri/clipboard";
import type { OpenFileFn } from "../../features/search/model/search";
import { sessionDisplayTitle } from "../../features/sessions/model/session";
import { nextUnseenFinishedSessions } from "../../features/sessions/model/sessionDone";
import { orderedSessionActionIds, pruneSessionSelection, toggleSessionSelection } from "../../features/sessions/model/sessionSelection";
import type { PaneEdge } from "../../features/workspace/model/layout";
import { LAYER } from "../../shared/lib/layers";
import { RevealHeight } from "../../shared/ui/RevealHeight";
import { compareSessionSummaries, filterSessionsByArchive, filterSessionsByQuery } from "../../features/sessions/data/sessionHistory";
import { addSessionToFolder, applySessionListDrop, buildSessionList, createFolderWithSessions, dissolveFolder, folderContaining, folderShellFill, loadPinnedSessionsCollapsed, loadReminderSessionsCollapsed, loadSessionFolders, mergeFolderSessionSummaries, pruneSessionFolders, removeSessionFromFolder, renameFolder, reorderSessionFolders, savePinnedSessionsCollapsed, saveReminderSessionsCollapsed, saveSessionFolders, sessionListNavigationIds, setFolderCollapsed, setFolderColor, setFolderCustomColor, subscribeSessionFolders, ungroupedSessions } from "../../features/sessions/model/sessionFolders";
import type { SessionFolder, SessionListDropTarget } from "../../features/sessions/model/sessionFolders";
import { LIST_PAGE_SIZE, listWindowSize } from "../../shared/lib/listWindow";
import { filterSessionsByHarness, filterSessionsByStatus, filterSessionsByTime, harnessesInSessions, hasActiveSessionFilters, loadSessionSidebarFilters, saveSessionSidebarFilters } from "../../features/sessions/model/sessionFilters";
import type { SessionSidebarFilters } from "../../features/sessions/model/sessionFilters";
import type { HarnessId, LinkedWorkItem } from "../../features/sessions/model/session";
import type { LiveAgent } from "../../features/sessions/model/liveAgents";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { SettingsSectionId } from "../../features/settings/model/settings";
import type { InstalledUpdate } from "../model/updateNotice";
import { useDragResize } from "../../shared/hooks/useDragResize";
import { useGitFileStatuses } from "../../features/source-control/hooks/useGitFileStatuses";
import { useLockOverscroll } from "../../shared/hooks/useLockOverscroll";
import { useProjectDiffStats } from "../../features/source-control/hooks/useProjectDiffStats";
import { useSortable } from "../../shared/hooks/useSortable";
import { useAnimatedReorder } from "../../shared/hooks/useAnimatedReorder";
import { collectRailProjects, loadProjectRailOrder, looksLikeProject, projectRailItems, saveProjectRailOrder, isRemoteProjectPath, sameProjectPath } from "../../features/projects/model/recents";
import type { RecentProject } from "../../features/projects/model/recents";
import { ExplorerMenu } from "../../features/files/ui/ExplorerMenu";
import type { ExplorerMenuItem } from "../../features/files/ui/ExplorerMenu";
import { FileTree } from "../../features/files/ui/FileTree";
import { LiveAgentsPreview } from "../../features/sessions/ui/LiveAgentsPreview";
import { ProjectRail } from "./ProjectRail";
import { InboxNotificationMenu } from "../../features/inbox/ui/InboxNotificationMenu";
import { RailAction } from "./RailAction";
import { DevModeSlot, TabVisitNav } from "./TitleBar";
import { ProjectSearch } from "../../features/projects/ui/ProjectSearch";
import { pickerProjects, ProjectPickerPopover } from "../../features/projects/ui/SearchableProjectPicker";
import { useProjectMenu } from "./useProjectMenu";
import { SessionFiltersMenu } from "../../features/sessions/ui/SessionFiltersMenu";
import { LinkSessionWorkItemDialog } from "../../features/sessions/ui/LinkSessionWorkItemDialog";
import { sessionReminderPresets } from "../../features/sessions/ui/sessionReminderPresets";
import { formatReminderTime, reminderTime } from "../../features/sessions/model/sessionReminders";
import type { SessionReminder } from "../../features/sessions/model/sessionReminders";
import { SessionsEmpty } from "../../features/sessions/ui/SessionsEmpty";
import { SidebarUpdateFooter } from "./SidebarUpdate";
import { SourceControl } from "../../features/source-control/ui/SourceControl";
import { GitHistoryGraph } from "../../features/source-control/ui/GitHistoryGraph";
import { isPulseAgentSession, pulseAgentsSnapshot, subscribePulseAgents } from "../../features/pulses/model/mono";
import { isHabitRun } from "../../features/pulses/model/monoHabits";
import { PulseAgentRailSection } from "./MonoRailSection";
import type { PulseAgentRailProps } from "./MonoRailSection";
import { refreshRemoteProjectSessions, remoteRequest, remotePendingWorktree, remoteSessionFor, useRemoteProjectSessions } from "../../features/connections/model/connections";
import { parseRemotePath, remotePath, remoteProjectFor } from "../../features/connections/model/remoteProjects";
import { DEFAULT_WIDTH, INSET_MIN_WIDTH, MAX_WIDTH, MIN_WIDTH, PEEK_CLOSE_DELAY, PEEK_EDGE, PEEK_HOLDING_MENU, REMINDERS_COLOR, SessionsHeaderButton, SidebarNavList, SidebarSectionLabel, TAB_LABELS, WorkspaceTitleActions, projectPathBusy, sessionAgeLabel } from "./sidebar/SidebarPrimitives";
import type { SidebarTab } from "./sidebar/SidebarPrimitives";
import { DiffStat, SessionCard, SessionListItem, SessionRenameRow } from "./sidebar/SessionCard";
import type { SessionInsertMotion } from "./sidebar/SessionCard";
import { ProjectSpacesBar, SidebarProjectPicker } from "./sidebar/ProjectSpacesBar";
import { FolderColorSwatches, FolderRenameRow, FolderRow } from "./sidebar/FolderRow";
import { CompactProjectRail } from "./sidebar/CompactProjectRail";
import { RightPanel } from "./sidebar/RightPanel";

export { SessionCard } from "./sidebar/SessionCard";

let rememberedWidth = DEFAULT_WIDTH;

export type Props = {
  cwd: string;
  /** Working copy for Changes / explorer git. Falls back to `cwd`. */
  gitCwd?: string;
  /** Branch identity shown for a worktree whose folder has a temporary name. */
  explorerRootLabel?: string;
  /** Open tabs per worktree path key, for the worktree switcher. */
  worktreeTabStats?: ReadonlyMap<string, { tabs: number; busy: boolean }>;
  onSelectWorkspace?: (focus?: WorktreeFocus) => void;
  workspaceSwitchPending?: boolean;
  workspaceSwitchError?: string;
  open: boolean;
  sessions: SessionSummary[];
  busySessionIds: Set<string>;
  approvalSessionIds: Set<string>;
  activeSessionId?: string;
  /** Open tabs, including blank ones not yet in history. */
  openSessions?: readonly SessionSummary[];
  status: "idle" | "error";
  /** First listing for this project has not arrived yet. */
  pending: boolean;
  onSelectSession: (sessionId: string) => void;
  onSelectRemoteSession?: (project: string, sessionId: string) => void;
  onRemoteSessionDeleted?: (sessionId: string) => void;
  onSessionNavigationOrder?: (ids: readonly string[]) => void;
  onPrefetchSession?: (sessionId: string) => void;
  onPlaceSessionOnPane?: (
    sessionId: string,
    targetId: string,
    edge: PaneEdge,
  ) => void;
  onRenameSession?: (sessionId: string, title: string) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => void;
  onArchiveSessions?: (
    sessionIds: readonly string[],
    archived: boolean,
  ) => void;
  onPinSession?: (sessionId: string, pinned: boolean) => void;
  onPinSessions?: (sessionIds: readonly string[], pinned: boolean) => void;
  onSetSessionLinkedWorkItem?: (
    sessionId: string,
    item: LinkedWorkItem | undefined,
  ) => void;
  reminders?: readonly SessionReminder[];
  onSetReminders?: (sessionIds: readonly string[], dueAt: number) => void;
  onCancelReminders?: (sessionIds: readonly string[]) => void;
  onDeleteSession?: (sessionId: string) => void;
  onDeleteSessions?: (sessionIds: readonly string[]) => void;
  onOpenFile: OpenFileFn;
  onOpenTerminal?: (cwd: string) => void;
  onFileMoved?: (from: string, to: string) => void;
  onFileDeleted?: (path: string) => void;
  tab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  filesSearchOpen: boolean;
  onFilesSearchOpenChange: (open: boolean) => void;
  onOpenFilesSearch?: () => void;
  searchFocusToken?: number;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onOpenDiff?: (path: string, kind?: GitFileDiffKind, pin?: boolean) => void;
  onOpenAllChanges?: (kind: GitFileDiffKind) => void;
  onOpenCommit?: (commit: GitHistoryCommit, pin?: boolean) => void;
  selectedDiffPath?: string;
  selectedDiffKind?: GitFileDiffKind;
  selectedCommitSha?: string;
  textHarness?: HarnessId;
  recents?: RecentProject[];
  busyProjectPaths?: Iterable<string>;
  liveAgents?: LiveAgent[];
  onSelectAgent?: (sessionId: string) => void;
  onSelectProject?: (path: string) => void;
  onOpenProject?: () => void;
  onRemoveProject?: (path: string, options: { purgeData: boolean }) => void;
  onRelinkProject?: (path: string) => void;
  onNew?: () => string | void;
  onImportExternal?: () => void;
  onNewTerminal?: () => void;
  onSearch?: () => void;
  onOpenInbox?: () => void;
  onOpenInboxItem?: (item: LinkedWorkItem, sessionId: string) => void;
  onOpenNotes?: () => void;
  onOpenAutomations?: () => void;
  onGoToFile?: () => void;
  searchActive?: boolean;
  inboxActive?: boolean;
  notesActive?: boolean;
  automationsActive?: boolean;
  notesEnabled?: boolean;
  onToggleProjectRail?: () => void;
  projectRailOpen?: boolean;
  compactProjectRail?: boolean;
  titleBarAbove?: boolean;
  /**
   * The inset layout sets the sidebar on the window's outer glass, beside its
   * card. Its header menu switches projects, so the rail only shows to carry
   * the settings navigation.
   */
  inset?: boolean;
  /**
   * Inset layout: Explorer, Changes and Graph render into this panel beside the
   * card, and the sidebar keeps to the sessions.
   */
  rightPanel?: {
    host: HTMLElement | null;
    open: boolean;
    tab: RightPanelTab;
    onTabChange: (tab: RightPanelTab) => void;
  };
  unseenFinishedIds?: Set<string>;
  inboxUnseen?: boolean;
  /** Linked GitHub work changed after the session last advanced. */
  linkedSessionUpdateIds?: ReadonlySet<string>;
  settingsOpen?: boolean;
  settingsSection?: SettingsSectionId;
  onOpenSettings?: () => void;
  onOpenNotificationSettings?: (projectPath?: string) => void;
  onSelectSettingsSection?: (section: SettingsSectionId) => void;
  onCloseSettings?: () => void;
  updateNotice?: InstalledUpdate | null;
  onOpenWhatsNew?: (version: string) => void;
  onDismissUpdate?: () => void;
  /** The Monos on the rail; absent while Monos are off. */
  pulseAgents?: PulseAgentRailProps;
  /** A Mono fills the main area, which has no project sidebar. */
  pulseAgentViewActive?: boolean;
};

function SidebarComponent({
  cwd,
  gitCwd,
  explorerRootLabel,
  worktreeTabStats,
  onSelectWorkspace,
  workspaceSwitchPending,
  workspaceSwitchError,
  open,
  sessions,
  busySessionIds,
  approvalSessionIds,
  activeSessionId,
  openSessions = [],
  status,
  pending,
  onSelectSession: onSelectLocalSession,
  onSelectRemoteSession,
  onRemoteSessionDeleted,
  onSessionNavigationOrder,
  onPrefetchSession: onPrefetchLocalSession,
  onPlaceSessionOnPane: onPlaceLocalSessionOnPane,
  onRenameSession: onRenameLocalSession,
  onArchiveSession: onArchiveLocalSession,
  onArchiveSessions: onArchiveLocalSessions,
  onPinSession: onPinLocalSession,
  onPinSessions: onPinLocalSessions,
  onSetSessionLinkedWorkItem: onSetLocalSessionLinkedWorkItem,
  reminders = [],
  onSetReminders,
  onCancelReminders,
  onDeleteSession: onDeleteLocalSession,
  onDeleteSessions: onDeleteLocalSessions,
  onOpenFile,
  onOpenTerminal,
  onFileMoved,
  onFileDeleted,
  tab: requestedTab,
  onTabChange,
  filesSearchOpen,
  onFilesSearchOpenChange,
  onOpenFilesSearch,
  searchFocusToken = 0,
  canGoBack = false,
  canGoForward = false,
  onGoBack,
  onGoForward,
  onOpenDiff,
  onOpenAllChanges,
  onOpenCommit,
  selectedDiffPath,
  selectedDiffKind,
  selectedCommitSha,
  textHarness,
  recents = [],
  busyProjectPaths,
  liveAgents = [],
  onSelectAgent,
  onSelectProject,
  onOpenProject,
  onRemoveProject,
  onRelinkProject,
  onNew,
  onImportExternal,
  onSearch,
  onOpenInbox,
  onOpenInboxItem,
  onOpenNotes,
  onOpenAutomations,
  onGoToFile,
  searchActive = false,
  inboxActive = false,
  notesActive = false,
  automationsActive = false,
  notesEnabled = true,
  onToggleProjectRail,
  projectRailOpen = true,
  compactProjectRail = true,
  titleBarAbove = false,
  inset = false,
  rightPanel,
  unseenFinishedIds: unseenFinishedIdsProp,
  inboxUnseen = false,
  linkedSessionUpdateIds = new Set(),
  settingsOpen = false,
  settingsSection = "general",
  onOpenSettings,
  onOpenNotificationSettings,
  onSelectSettingsSection,
  onCloseSettings,
  updateNotice = null,
  onOpenWhatsNew,
  onDismissUpdate,
  pulseAgents,
  pulseAgentViewActive = false,
}: Props) {
  const trafficLightsVisible = useTrafficLightsVisible();
  const remoteProject = isRemoteProjectPath(cwd);
  const tab: SidebarTabId = requestedTab;
  const remote = useRemoteProjectSessions(cwd, remoteProject);
  const hostProject = remoteProject ? remoteProjectFor(cwd) : undefined;
  const remoteChange = async (
    sessionId: string,
    patch: {
      title?: string;
      archived?: boolean;
      pinned?: boolean;
      linkedWorkItem?: LinkedWorkItem | null;
    },
  ) => {
    if (!remote.machine || !hostProject) {
      window.alert("Connect this project's machine to change its sessions.");
      return;
    }
    try {
      await remoteRequest(remote.machine.id, "sessions.update", {
        projectId: hostProject.projectId,
        sessionId,
        ...patch,
      });
      refreshRemoteProjectSessions();
    } catch (error) {
      window.alert(`Could not update this session.\n\n${String(error)}`);
    }
  };
  const remoteDelete = async (sessionIds: readonly string[]) => {
    if (sessionIds.length === 0) return;
    if (!remote.machine || !hostProject) {
      window.alert("Connect this project's machine to delete its sessions.");
      return;
    }
    if (
      !window.confirm(
        `Delete ${sessionIds.length === 1 ? "this conversation" : `${sessionIds.length} conversations`}? This can’t be undone.`,
      )
    )
      return;
    try {
      for (const sessionId of sessionIds) {
        await remoteRequest(remote.machine.id, "sessions.delete", {
          projectId: hostProject.projectId,
          sessionId,
        });
        onRemoteSessionDeleted?.(sessionId);
      }
      refreshRemoteProjectSessions();
    } catch (error) {
      window.alert(`Could not delete this session.\n\n${String(error)}`);
      refreshRemoteProjectSessions();
    }
  };
  const onSelectSession = remoteProject
    ? (sessionId: string) => onSelectRemoteSession?.(cwd, sessionId)
    : onSelectLocalSession;
  const onPrefetchSession = remoteProject ? undefined : onPrefetchLocalSession;
  const onPlaceSessionOnPane = remoteProject
    ? undefined
    : onPlaceLocalSessionOnPane;
  const onRenameSession = remoteProject
    ? (sessionId: string, title: string) => {
        void remoteChange(sessionId, { title });
      }
    : onRenameLocalSession;
  const onArchiveSession = remoteProject
    ? (sessionId: string, archived: boolean) => {
        void remoteChange(sessionId, { archived });
      }
    : onArchiveLocalSession;
  const onArchiveSessions = remoteProject
    ? (sessionIds: readonly string[], archived: boolean) => {
        void Promise.all(
          sessionIds.map((id) => remoteChange(id, { archived })),
        );
      }
    : onArchiveLocalSessions;
  const onPinSession = remoteProject
    ? (sessionId: string, pinned: boolean) => {
        void remoteChange(sessionId, { pinned });
      }
    : onPinLocalSession;
  const onPinSessions = remoteProject
    ? (sessionIds: readonly string[], pinned: boolean) => {
        void Promise.all(sessionIds.map((id) => remoteChange(id, { pinned })));
      }
    : onPinLocalSessions;
  const onDeleteSession = remoteProject
    ? (sessionId: string) => {
        void remoteDelete([sessionId]);
      }
    : onDeleteLocalSession;
  const onDeleteSessions = remoteProject
    ? (sessionIds: readonly string[]) => {
        void remoteDelete(sessionIds);
      }
    : onDeleteLocalSessions;
  const onSetSessionLinkedWorkItem = remoteProject
    ? (sessionId: string, item: LinkedWorkItem | undefined) => {
        void remoteChange(sessionId, { linkedWorkItem: item ?? null });
      }
    : onSetLocalSessionLinkedWorkItem;
  const activeRemoteId = activeSessionId
    ? remoteSessionFor(activeSessionId)
    : undefined;
  const activeListedSessionId = remoteProject
    ? activeRemoteId
    : activeSessionId;
  const listedBusySessionIds = remoteProject
    ? new Set(
        remote.sessions
          .filter(
            (session) => session.status === "running" && !session.needsInput,
          )
          .map((session) => session.id),
      )
    : busySessionIds;
  const listedApprovalSessionIds = remoteProject
    ? new Set(
        remote.sessions
          .filter((session) => session.needsInput)
          .map((session) => session.id),
      )
    : approvalSessionIds;
  const projectSessions: SessionSummary[] = useMemo(
    () =>
      remoteProject
        ? remote.sessions.map((session) => ({
            id: session.id,
            cwd,
            harness: session.harness,
            model: session.model ?? "",
            runtimeMode: session.runtimeMode ?? "supervised",
            providerSessionId: session.providerSessionId ?? undefined,
            title: session.title,
            createdAt: session.createdAt ?? session.updatedAt,
            updatedAt: session.updatedAt,
            archived: session.archived,
            pinned: session.pinned,
            linkedWorkItem: session.linkedWorkItem,
            draft: session.draft,
            repo: session.repo,
            branch: session.branch,
            worktreeCwd: session.worktreeCwd,
          }))
        : sessions,
    [remoteProject, remote.sessions, sessions, cwd],
  );
  const remoteExecutionCwd =
    remote.sessions.find((session) => session.id === activeRemoteId)?.cwd ??
    (activeSessionId ? remotePendingWorktree(activeSessionId) : undefined) ??
    (remoteProject && gitCwd && gitCwd !== cwd
      ? (parseRemotePath(gitCwd)?.hostPath ?? gitCwd)
      : undefined) ??
    undefined;
  const gitRoot =
    remoteProject && hostProject
      ? remotePath(
          hostProject.environmentId,
          remoteExecutionCwd ?? hostProject.cwd,
        )
      : gitCwd || cwd;
  const minWidth = inset ? INSET_MIN_WIDTH : MIN_WIDTH;
  const resize = useDragResize({
    min: minWidth,
    max: () => Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.5)),
    defaultWidth: DEFAULT_WIDTH,
    initial: rememberedWidth,
    onCommit: (next) => {
      rememberedWidth = next;
    },
  });
  const { setPaneWidth: setSidebarWidth } = resize;
  const railSharedWidth = useMemo(
    () => ({
      width: resize.width,
      min: minWidth,
      max: () => Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.5)),
      onCommit: (next: number) => {
        rememberedWidth = next;
        setSidebarWidth(next);
      },
    }),
    [resize.width, minWidth, setSidebarWidth],
  );
  const [tabOrder, setTabOrder] = useState<SidebarTab[]>(loadSidebarTabOrder);
  const [rightTabOrder, setRightTabOrder] =
    useState<RightPanelTab[]>(loadRightPanelTabOrder);
  const [now, setNow] = useState(() => Date.now());
  const sessionsLock = useLockOverscroll<HTMLDivElement>();
  const sessionsScrollRef = useRef<HTMLDivElement>(null);
  const [sessionMenu, setSessionMenu] = useState<{
    x: number;
    y: number;
    sessionId: string;
  } | null>(null);
  const [linkingSession, setLinkingSession] = useState<SessionSummary | null>(
    null,
  );
  const [selectedSessionIds, setSelectedSessionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const contextSelectionRef = useRef(false);
  const selectionAnchorRef = useRef<string | null>(null);
  const [folderMenu, setFolderMenu] = useState<{
    x: number;
    y: number;
    folderId: string;
  } | null>(null);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(
    null,
  );
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [sessionFolders, setSessionFolders] = useState<SessionFolder[]>(() =>
    loadSessionFolders(cwd),
  );
  const [pinnedSessionsCollapsed, setPinnedSessionsCollapsed] = useState(() =>
    loadPinnedSessionsCollapsed(cwd),
  );
  const [reminderSessionsCollapsed, setReminderSessionsCollapsed] = useState(
    () => loadReminderSessionsCollapsed(cwd),
  );
  const [sessionDrop, setSessionDrop] = useState<SessionListDropTarget | null>(
    null,
  );
  const [sessionFilters, setSessionFilters] = useState(
    loadSessionSidebarFilters,
  );
  const [filterMenu, setFilterMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [sessionListLimit, setSessionListLimit] = useState(LIST_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLLIElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingFolderSessionIds = useRef(new Set<string>());
  const busyIdsRef = useRef(busySessionIds);
  const focusedSessionIdRef = useRef(activeSessionId);
  const unseenFinishedLocalRef = useRef<Set<string>>(new Set());
  if (
    busyIdsRef.current !== busySessionIds ||
    focusedSessionIdRef.current !== activeSessionId
  ) {
    unseenFinishedLocalRef.current = nextUnseenFinishedSessions({
      previousBusyIds: busyIdsRef.current,
      busyIds: busySessionIds,
      previousUnseenIds: unseenFinishedLocalRef.current,
      focusedSessionId: activeSessionId,
    });
    busyIdsRef.current = busySessionIds;
    focusedSessionIdRef.current = activeSessionId;
  }
  const unseenFinishedIds =
    unseenFinishedIdsProp ?? unseenFinishedLocalRef.current;
  // Revisits render straight from cache, so this is only ever true the first
  // time a project is opened.
  const pendingFirstLoad = remoteProject
    ? !!remote.machine && !remote.loaded && projectSessions.length === 0
    : pending && sessions.length === 0;
  const worktreeFocus = useWorktreeFocus(cwd);
  const focusedWorktree = remoteProject ? undefined : worktreeFocus;
  useSyncExternalStore(subscribePulseAgents, pulseAgentsSnapshot);
  const listableSessions = mergeFolderSessionSummaries(
    projectSessions,
    remoteProject ? [] : openSessions,
    sessionFolders,
  ).filter(
    (session) =>
      !isPulseAgentSession(session.id) &&
      !("ephemeral" in session && session.ephemeral) &&
      !isHabitRun(session.id) &&
      !session.orchestrationLeadId &&
      inWorktreeFocus(session, focusedWorktree),
  );
  // Sessions saved hidden still show when a listed session started them:
  // /operator launches were once hidden like a Mono's by mistake. A Mono's
  // chat is never listed, so its hidden launches stay hidden.
  const shownSessionIds = new Set(
    listableSessions
      .filter((session) => !session.sidebarHidden)
      .map((session) => session.id),
  );
  const listedSessions = listableSessions.filter(
    (session) =>
      !session.sidebarHidden ||
      !!startedSessionCaller(session.id, shownSessionIds),
  );
  const visibleSessions = [
    ...filterSessionsByQuery(
      filterSessionsByStatus(
        filterSessionsByTime(
          filterSessionsByHarness(
            filterSessionsByArchive(
              listedSessions,
              sessionFilters.showArchived,
            ),
            sessionFilters.hiddenHarnesses,
          ),
          sessionFilters.time,
          now,
        ),
        sessionFilters.status,
        listedBusySessionIds,
        listedApprovalSessionIds,
        unseenFinishedIds,
      ),
      searchQuery,
    ),
  ].sort(compareSessionSummaries);
  // The inset list hangs the sessions an /operator thread started under it,
  // like an orchestrator's agents, rather than listing them on their own.
  const startedSessions = inset
    ? groupStartedSessions(visibleSessions)
    : NO_STARTED_SESSIONS;
  // Launches the sidebar has already shown for this project. Anything newer
  // grows in under its caller; what is there when a project opens does not.
  const knownStarted = useRef<{ cwd: string; ids: Set<string> } | null>(null);
  if (!knownStarted.current || knownStarted.current.cwd !== cwd)
    knownStarted.current = { cwd, ids: new Set(startedSessions.childIds) };
  const freshStarted = new Set(
    [...startedSessions.childIds].filter(
      (id) => !knownStarted.current!.ids.has(id),
    ),
  );
  useEffect(() => {
    for (const id of freshStarted) knownStarted.current?.ids.add(id);
  });
  const listedVisibleSessions = startedSessions.childIds.size
    ? visibleSessions.filter(
        (session) => !startedSessions.childIds.has(session.id),
      )
    : visibleSessions;
  const filtersActive = hasActiveSessionFilters(sessionFilters);
  const searchNarrowed = Boolean(searchQuery.trim());
  // Summaries for the whole project stay in `sessions` so filters still work.
  // Folders sit above the ungrouped list. Only a page of ungrouped cards
  // mounts; the sentinel below asks for the next page.
  const reminderIds = new Set(reminders.map((reminder) => reminder.sessionId));
  const reminderGroup = {
    sessionIds: [...reminders]
      .sort((a, b) => a.dueAt - b.dueAt)
      .map((reminder) => reminder.sessionId),
    collapsed: reminderSessionsCollapsed,
  };
  const ungroupedVisible = ungroupedSessions(
    listedVisibleSessions,
    sessionFolders,
  ).filter((session) => !reminderIds.has(session.id));
  const activeUngroupedIndex = ungroupedVisible.findIndex(
    (session) => session.id === activeListedSessionId,
  );
  const shownUngroupedCount = listWindowSize(
    ungroupedVisible.length,
    sessionListLimit,
    activeUngroupedIndex,
  );
  const shownUngrouped = ungroupedVisible.slice(0, shownUngroupedCount);
  const fullSessionListEntries = buildSessionList(
    listedVisibleSessions,
    sessionFolders,
    ungroupedVisible,
    pinnedSessionsCollapsed,
    reminderGroup,
  );
  const sessionListEntries = buildSessionList(
    listedVisibleSessions,
    sessionFolders,
    shownUngrouped,
    pinnedSessionsCollapsed,
    reminderGroup,
  );
  const firstLooseSessionIndex = sessionListEntries.findIndex(
    (entry) => entry.kind === "session",
  );
  // Reminders, folders and Pinned come first, under one label.
  const firstGroupIndex = sessionListEntries.findIndex(
    (entry) => entry.kind !== "session",
  );
  const groupFollows = (index: number) => {
    const next = sessionListEntries[index + 1];
    return !!next && next.kind !== "session";
  };
  // The inset list heads its loose sessions by when they were last active,
  // the order they are sorted in, so each label starts one unbroken run.
  const looseSessionLabels = new Map<number, string>();
  if (inset) {
    let previous: string | undefined;
    sessionListEntries.forEach((entry, index) => {
      if (entry.kind !== "session") return;
      const label = sessionAgeLabel(entry.session.updatedAt, now);
      if (label !== previous) looseSessionLabels.set(index, label);
      previous = label;
    });
  }
  const sessionNavigationIds = sessionListNavigationIds(
    fullSessionListEntries,
    searchNarrowed,
  );
  const sessionNavigationKey = sessionNavigationIds.join("\0");
  useEffect(() => {
    onSessionNavigationOrder?.(sessionNavigationIds);
  }, [onSessionNavigationOrder, sessionNavigationKey]);
  useEffect(() => {
    if (tab !== "sessions") {
      selectionAnchorRef.current = null;
      setSelectedSessionIds(new Set());
      return;
    }
    const available = new Set(sessionNavigationIds);
    if (
      selectionAnchorRef.current &&
      !available.has(selectionAnchorRef.current)
    ) {
      selectionAnchorRef.current = null;
    }
    setSelectedSessionIds((current) =>
      pruneSessionSelection(current, available),
    );
  }, [cwd, tab, sessionNavigationKey]);
  const hasMoreSessions = shownUngroupedCount < ungroupedVisible.length;
  const sessionListKey = `${cwd}\0${sessionFilters.showArchived}\0${sessionFilters.time}\0${sessionFilters.hiddenHarnesses.join(",")}\0${sessionFilters.status.working}\0${sessionFilters.status.needsApproval}\0${sessionFilters.status.done}\0${searchQuery}`;
  const sessionHarnesses = harnessesInSessions(projectSessions);
  const narrowedByUser = searchNarrowed || filtersActive;
  const visibleTabs = tabOrder.filter((itemId) => itemId !== "inbox");
  const onReorderTabs = (ids: SidebarTab[]) => {
    const reordered = new Set(ids);
    let index = 0;
    const next = tabOrder.map((itemId) =>
      reordered.has(itemId) ? ids[index++] : itemId,
    );
    setTabOrder(next);
    saveSidebarTabOrder(next);
  };
  const onReorderRightTabs = (tabs: RightPanelTab[]) => {
    setRightTabOrder(tabs);
    saveRightPanelTabOrder(tabs);
  };
  const sortable = useAnimatedReorder(visibleTabs, onReorderTabs);
  const visibleFolderIds = sessionListEntries.flatMap((entry) =>
    entry.kind === "folder" ? [entry.folder.id] : [],
  );
  const folderSortable = useSortable(
    visibleFolderIds,
    (ids) => {
      setSessionFolders((current) => {
        const next = reorderSessionFolders(current, ids);
        if (next === current) return current;
        saveSessionFolders(cwd, next);
        return next;
      });
    },
    { axis: "y" },
  );
  const showProjectRail = Boolean(onSelectProject && onOpenProject);
  // Settings live in the rail slot, so they keep it visible even when the
  // project rail itself is collapsed.
  const railVisible = showProjectRail && (projectRailOpen || settingsOpen);
  // Keep the full rail mounted after its first reveal so reopening does not
  // recreate every project row and restart their Git-stat subscriptions.
  const railMounted = useRef(railVisible);
  if (railVisible) railMounted.current = true;
  const compactRailVisible =
    compactProjectRail && showProjectRail && !railVisible;
  const inProject = looksLikeProject(cwd);
  const showSidebarFooter = !projectRailOpen;
  const otherViewActive =
    searchActive ||
    inboxActive ||
    notesActive ||
    automationsActive ||
    settingsOpen;
  // A remembered Mono sits underneath these views; select it only while visible.
  const railPulseAgents = pulseAgents
    ? { ...pulseAgents, activeId: otherViewActive ? undefined : pulseAgents.activeId }
    : undefined;
  // Likewise the session they cover stays current but isn't shown selected.
  const highlightedSessionId =
    otherViewActive || pulseAgentViewActive ? undefined : activeListedSessionId;
  // The inset sidebar holds the links to search, inbox, notes and
  // automations, and lets new users open their first project and Settings.
  // It stays available without a project; only settings take its place.
  // The classic sidebar only has project-scoped tools and sessions.
  const sidebarAvailable = inset
    ? !settingsOpen
    : !otherViewActive && !pulseAgentViewActive && inProject;
  const sidebarVisible = open && sidebarAvailable;
  // With the sidebar collapsed beside the compact rail, its tab shortcuts
  // open the sidebar temporarily until the user clicks away.
  const drawerMode = compactRailVisible && !open;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const drawerVisible = drawerMode && drawerOpen && sidebarAvailable;
  // A dismissed drawer stays mounted while it slides shut. Anything that takes
  // its place (the pinned sidebar, another view) drops it at once.
  const [drawerMounted, setDrawerMounted] = useState(false);
  const drawerClosing =
    drawerMounted && !drawerVisible && drawerMode && sidebarAvailable;
  const drawerRendered = drawerVisible || drawerClosing;
  const drawerAnimation = useRef<Animation | null>(null);
  // The inset layout peeks a collapsed sidebar out over the workspace while
  // the pointer rests on the window's left edge or the sidebar toggle.
  const peekMode = inset && !open && sidebarAvailable;
  const [peekOpen, setPeekOpen] = useState(false);
  const peekOpenRef = useRef(false);
  peekOpenRef.current = peekOpen;
  const peekRef = useRef<HTMLDivElement>(null);
  const peekBackdropRef = useRef<HTMLDivElement>(null);
  const peekVisible = peekMode && peekOpen;
  const [peekMounted, setPeekMounted] = useState(false);
  const peekClosing = peekMounted && !peekVisible && peekMode;
  const peekRendered = peekVisible || peekClosing;
  const peekAnimation = useRef<Animation[] | null>(null);
  const panelOpen = open || drawerVisible || peekVisible;
  // Keep the hidden explorer intact when a chat tab changes worktrees. Its
  // rows and file icons only need rebuilding when Files is actually shown.
  // The inset layout's project tools follow the right panel rather than the
  // sidebar's own tab.
  const paneHost = inset ? rightPanel : undefined;
  const paneTab: SidebarTab | RightPanelTab | null = paneHost
    ? paneHost.open && inProject
      ? paneHost.tab
      : null
    : tab;
  const panesOpen = paneHost ? paneTab != null : panelOpen;
  const explorer = useRef<{ cwd: string; rootLabel?: string } | null>(null);
  if (panesOpen && paneTab === "files") {
    explorer.current = { cwd: gitRoot, rootLabel: explorerRootLabel };
  }
  const gitStatuses = useGitFileStatuses(
    gitRoot,
    panesOpen && paneTab === "files",
  );
  const changeStats = useProjectDiffStats(gitRoot, panesOpen);

  useEffect(() => {
    if (!drawerMode || !sidebarAvailable) setDrawerOpen(false);
  }, [drawerMode, sidebarAvailable]);

  useEffect(() => {
    if (drawerVisible) setDrawerMounted(true);
    else if (!drawerClosing) setDrawerMounted(false);
  }, [drawerVisible, drawerClosing]);

  // Grow the drawer's width so the workspace is pushed along with it. A
  // reversal mid-slide starts from wherever the width currently is.
  useLayoutEffect(() => {
    const drawer = drawerRef.current;
    if (!drawerRendered || !drawer) {
      drawerAnimation.current = null;
      return;
    }
    const full =
      drawer.firstElementChild instanceof HTMLElement
        ? drawer.firstElementChild.offsetWidth
        : 0;
    const from = drawerAnimation.current
      ? drawer.getBoundingClientRect().width
      : drawerClosing
        ? full
        : 0;
    drawerAnimation.current?.cancel();
    drawerAnimation.current = null;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (typeof drawer.animate !== "function" || reduceMotion) {
      if (drawerClosing) setDrawerMounted(false);
      return;
    }
    const animation = drawer.animate(
      [{ width: `${from}px` }, { width: `${drawerClosing ? 0 : full}px` }],
      drawerClosing
        ? {
            duration: 160,
            easing: "cubic-bezier(0.4, 0, 1, 1)",
            fill: "forwards",
          }
        : { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    drawerAnimation.current = animation;
    animation.onfinish = () => {
      if (drawerAnimation.current !== animation) return;
      drawerAnimation.current = null;
      if (drawerClosing) setDrawerMounted(false);
    };
  }, [drawerRendered, drawerClosing]);

  useEffect(() => {
    if (!peekMode) setPeekOpen(false);
  }, [peekMode]);

  useEffect(() => {
    if (peekVisible) setPeekMounted(true);
    else if (!peekClosing) setPeekMounted(false);
  }, [peekVisible, peekClosing]);

  // Fade the panel in with a short drift from the edge, and the dim behind
  // it. A reversal midway starts from wherever both currently are.
  useLayoutEffect(() => {
    const panel = peekRef.current;
    const backdrop = peekBackdropRef.current;
    if (!peekRendered || !panel || !backdrop) {
      peekAnimation.current = null;
      return;
    }
    const hidden = { opacity: "0", transform: "translateX(-12px)" };
    const shown = { opacity: "1", transform: "none" };
    const running = peekAnimation.current;
    const from = running
      ? {
          opacity: getComputedStyle(panel).opacity,
          transform: getComputedStyle(panel).transform,
        }
      : peekClosing
        ? shown
        : hidden;
    const fromDim = running
      ? getComputedStyle(backdrop).opacity
      : peekClosing
        ? "1"
        : "0";
    running?.forEach((animation) => animation.cancel());
    peekAnimation.current = null;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (typeof panel.animate !== "function" || reduceMotion) {
      if (peekClosing) setPeekMounted(false);
      return;
    }
    const timing: KeyframeAnimationOptions = peekClosing
      ? {
          duration: 200,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)",
          fill: "forwards",
        }
      : { duration: 240, easing: "cubic-bezier(0.16, 1, 0.3, 1)" };
    const fade = panel.animate([from, peekClosing ? hidden : shown], timing);
    const dim = backdrop.animate(
      [{ opacity: fromDim }, { opacity: peekClosing ? "0" : "1" }],
      timing,
    );
    const animations = [fade, dim];
    peekAnimation.current = animations;
    fade.onfinish = () => {
      if (peekAnimation.current !== animations) return;
      peekAnimation.current = null;
      if (peekClosing) setPeekMounted(false);
    };
  }, [peekRendered, peekClosing]);

  useEffect(() => {
    if (!peekMode) return;
    let closeTimer: number | undefined;
    const cancelClose = () => {
      window.clearTimeout(closeTimer);
      closeTimer = undefined;
    };
    const scheduleClose = () => {
      if (closeTimer !== undefined) return;
      closeTimer = window.setTimeout(() => {
        closeTimer = undefined;
        setPeekOpen(false);
      }, PEEK_CLOSE_DELAY);
    };
    const onPointerMove = (event: PointerEvent) => {
      const el = event.target instanceof Element ? event.target : null;
      const onTrigger =
        !!el?.closest("[data-sidebar-peek-trigger]") ||
        (event.clientX <= PEEK_EDGE && !el?.closest("[data-inset-title-bar]"));
      if (onTrigger) {
        cancelClose();
        setPeekOpen(true);
        return;
      }
      if (!peekOpenRef.current) return;
      // Menus opened from the panel keep it out, as does a drag under way.
      if (
        peekRef.current?.contains(el) ||
        el?.closest("[data-popover-side]") ||
        document.querySelector(PEEK_HOLDING_MENU) ||
        event.buttons !== 0
      ) {
        cancelClose();
        return;
      }
      scheduleClose();
    };
    const onPointerLeave = () => {
      if (peekOpenRef.current && !document.querySelector(PEEK_HOLDING_MENU))
        scheduleClose();
    };
    // A click anywhere else puts the sidebar away at once.
    const onPointerDown = (event: PointerEvent) => {
      const el = event.target instanceof Element ? event.target : null;
      if (
        peekRef.current?.contains(el) ||
        el?.closest("[data-sidebar-peek-trigger],[data-popover-side]")
      ) {
        return;
      }
      cancelClose();
      setPeekOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (!peekOpenRef.current) return;
      cancelClose();
      setPeekOpen(false);
    };
    window.addEventListener("pointermove", onPointerMove);
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelClose();
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener(
        "pointerleave",
        onPointerLeave,
      );
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [peekMode]);

  useEffect(() => {
    if (!drawerVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setDrawerOpen(false);
    };
    // The rail's own shortcuts toggle the drawer, and menus opened from it
    // stay usable; anything else dismisses it.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const el = target instanceof Element ? target : null;
      if (drawerRef.current?.contains(el)) return;
      if (el?.closest("[data-compact-project-rail],[data-popover-side]")) {
        return;
      }
      setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [drawerVisible]);

  useEffect(() => {
    setSessionListLimit(LIST_PAGE_SIZE);
    const scroller = sessionsScrollRef.current;
    if (scroller) scroller.scrollTop = 0;
  }, [sessionListKey]);

  useEffect(() => {
    if (tab !== "sessions" || !hasMoreSessions) return;
    const sentinel = loadMoreRef.current;
    const root = sessionsScrollRef.current;
    if (!sentinel || !root) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setSessionListLimit((current) => current + LIST_PAGE_SIZE);
      },
      { root, rootMargin: "240px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [tab, hasMoreSessions, shownUngroupedCount]);

  useEffect(() => {
    setSessionFolders(loadSessionFolders(cwd));
    setPinnedSessionsCollapsed(loadPinnedSessionsCollapsed(cwd));
    setReminderSessionsCollapsed(loadReminderSessionsCollapsed(cwd));
    setRenamingFolderId(null);
    setFolderMenu(null);
    setSessionDrop(null);
    pendingFolderSessionIds.current.clear();
  }, [cwd]);

  useEffect(
    () =>
      subscribeSessionFolders(cwd, () => {
        setSessionFolders(loadSessionFolders(cwd));
      }),
    [cwd],
  );

  useEffect(() => {
    if (pending || status === "error") return;
    if (remoteProject && !remote.loaded) return;
    const known = new Set(projectSessions.map((session) => session.id));
    const completedFolderSessions = new Map<string, string>();
    for (const session of remoteProject ? [] : openSessions)
      known.add(session.id);
    if (activeListedSessionId) known.add(activeListedSessionId);
    if (remoteProject && activeSessionId) known.add(activeSessionId);
    if (remoteProject) {
      for (const folder of sessionFolders) {
        for (const shellId of folder.sessionIds) {
          const hostId = remoteSessionFor(shellId);
          if (hostId && known.has(hostId))
            completedFolderSessions.set(shellId, hostId);
        }
      }
    }
    for (const id of pendingFolderSessionIds.current) {
      known.add(id);
      const hostId = remoteProject ? remoteSessionFor(id) : undefined;
      if (hostId && known.has(hostId)) {
        completedFolderSessions.set(id, hostId);
        pendingFolderSessionIds.current.delete(id);
        continue;
      }
      if (
        projectSessions.some((session) => session.id === id) ||
        openSessions.some((session) => session.id === id)
      ) {
        pendingFolderSessionIds.current.delete(id);
      }
    }
    setSessionFolders((current) => {
      const migrated = completedFolderSessions.size
        ? current.map((folder) => ({
            ...folder,
            sessionIds: folder.sessionIds.map(
              (id) => completedFolderSessions.get(id) ?? id,
            ),
          }))
        : current;
      const next = pruneSessionFolders(migrated, known);
      if (next === current) return current;
      saveSessionFolders(cwd, next);
      return next;
    });
  }, [
    activeListedSessionId,
    activeSessionId,
    cwd,
    openSessions,
    pending,
    projectSessions,
    remoteProject,
    remote.loaded,
    sessionFolders,
    status,
  ]);

  useEffect(() => {
    if (tab !== "sessions") return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [tab]);

  useEffect(() => {
    if (tab !== "sessions") {
      setFilterMenu(null);
      setSearchQuery("");
    }
  }, [tab]);

  useEffect(() => {
    if (!sessionMenu && !folderMenu && !filterMenu) return;
    const onScroll = () => {
      closeSessionMenu();
      setFolderMenu(null);
      setFilterMenu(null);
    };
    const scrollParent = sessionsScrollRef.current ?? window;
    scrollParent.addEventListener("scroll", onScroll, true);
    return () => scrollParent.removeEventListener("scroll", onScroll, true);
  }, [sessionMenu, folderMenu, filterMenu]);

  useEffect(() => {
    if (selectedSessionIds.size === 0) return;
    const clear = () => {
      selectionAnchorRef.current = null;
      contextSelectionRef.current = false;
      setSelectedSessionIds(new Set());
      setSessionMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      clear();
    };
    // A pointer landing off the cards drops the selection; a menu acting on
    // it stays open, and the cards handle their own clicks.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const el = target instanceof Element ? target : null;
      if (el?.closest("[data-session-card],[data-popover-side]")) return;
      clear();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [selectedSessionIds.size]);

  const commitSessionFolders = (next: SessionFolder[]) => {
    setSessionFolders(next);
    saveSessionFolders(cwd, next);
  };

  const onNewInFolder = (folderId: string) => {
    const sessionId = onNew?.();
    if (!sessionId) return;
    pendingFolderSessionIds.current.add(sessionId);
    setSearchQuery("");
    setSessionFolders((current) => {
      const next = setFolderCollapsed(
        addSessionToFolder(current, folderId, sessionId),
        folderId,
        false,
      );
      saveSessionFolders(cwd, next);
      return next;
    });
  };

  const menuSessionIds = sessionMenu
    ? orderedSessionActionIds(
        sessionMenu.sessionId,
        selectedSessionIds,
        sessionNavigationIds,
      )
    : [];
  const menuSessions = menuSessionIds.flatMap((sessionId) => {
    const session = listedSessions.find((entry) => entry.id === sessionId);
    return session ? [session] : [];
  });
  const multipleMenuSessions = menuSessionIds.length > 1;
  const menuReminderTimes = [
    ...new Set(
      reminders
        .filter((reminder) => menuSessionIds.includes(reminder.sessionId))
        .map((reminder) => reminder.dueAt),
    ),
  ];
  const allMenuSessionsPinned =
    menuSessions.length > 0 && menuSessions.every((session) => session.pinned);
  const allMenuSessionsArchived =
    menuSessions.length > 0 &&
    menuSessions.every((session) => session.archived);
  const menuSessionFolder =
    menuSessionIds.length === 1
      ? folderContaining(sessionFolders, menuSessionIds[0])
      : undefined;
  const anyMenuSessionFoldered = menuSessionIds.some((sessionId) =>
    sessionFolders.some((folder) => folder.sessionIds.includes(sessionId)),
  );
  const canRemoveMenuSessionsFromFolders = multipleMenuSessions
    ? anyMenuSessionFoldered
    : !!menuSessionFolder;
  const menuFolder = folderMenu
    ? sessionFolders.find((folder) => folder.id === folderMenu.folderId)
    : undefined;
  const folderMenuItems: ExplorerMenuItem[] = [
    { kind: "item", id: "rename", label: "Rename", shortcut: "F2" },
    { kind: "sep" },
    { kind: "item", id: "ungroup", label: "Ungroup" },
  ];
  const sessionMenuItems: ExplorerMenuItem[] = [
    ...(onCancelReminders && menuReminderTimes.length > 0
      ? [
          {
            kind: "item" as const,
            id: "reminder:cancel",
            label: "Cancel reminder",
            description:
              menuReminderTimes.length === 1
                ? formatReminderTime(menuReminderTimes[0])
                : "Multiple reminder times",
          },
          { kind: "sep" as const },
        ]
      : []),
    ...(onPinSession || onPinSessions
      ? [
          {
            kind: "item" as const,
            id: "pin",
            label: allMenuSessionsPinned ? "Unpin" : "Pin",
          },
        ]
      : []),
    ...(!multipleMenuSessions && onRenameSession
      ? [
          {
            kind: "item" as const,
            id: "rename",
            label: "Rename",
            shortcut: "F2",
          },
        ]
      : []),
    ...(!multipleMenuSessions
      ? [
          {
            kind: "item" as const,
            id: "copy-session-id",
            label: "Copy session ID",
            submenu: [
              {
                kind: "item" as const,
                id: "copy-harness-session-id",
                label: "Harness session ID",
                disabled: !menuSessions[0]?.providerSessionId,
              },
              {
                kind: "item" as const,
                id: "copy-monocode-session-id",
                label: "PulseCode session ID",
              },
            ],
          },
        ]
      : []),
    ...(!multipleMenuSessions && onSetSessionLinkedWorkItem
      ? [
          {
            kind: "item" as const,
            id: "link-work-item",
            label: menuSessions[0]?.linkedWorkItem
              ? "Edit GitHub issue or PR link…"
              : "Link GitHub issue or PR…",
          },
        ]
      : []),
    {
      kind: "item",
      id: "reminder",
      label: "Remind me",
      disabled: !onSetReminders,
      submenu: sessionReminderPresets(),
    },
    { kind: "sep" as const },
    { kind: "item" as const, id: "folder-new", label: "New folder" },
    ...(sessionFolders.length > 0 ? [{ kind: "sep" as const }] : []),
    ...sessionFolders.map((folder) => ({
      kind: "item" as const,
      id: `folder-add:${folder.id}`,
      label: `Add to ${folder.name}`,
      checked:
        menuSessionIds.length > 0 &&
        menuSessionIds.every((sessionId) =>
          folder.sessionIds.includes(sessionId),
        ),
    })),
    ...(canRemoveMenuSessionsFromFolders
      ? [
          {
            kind: "item" as const,
            id: "folder-remove",
            label: multipleMenuSessions
              ? "Remove from folders"
              : "Remove from folder",
          },
        ]
      : []),
    ...(onArchiveSession ||
    onArchiveSessions ||
    onDeleteSession ||
    onDeleteSessions
      ? [
          { kind: "sep" as const },
          ...(onArchiveSession || onArchiveSessions
            ? [
                {
                  kind: "item" as const,
                  id: "archive",
                  label: allMenuSessionsArchived ? "Unarchive" : "Archive",
                },
              ]
            : []),
          ...(onDeleteSession || onDeleteSessions
            ? [
                {
                  kind: "item" as const,
                  id: "delete",
                  label: "Delete",
                  shortcut: "⌫",
                  danger: true,
                },
              ]
            : []),
        ]
      : []),
  ];

  const onSessionContextMenu = (
    sessionId: string,
    e: ReactMouseEvent<HTMLDivElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    contextSelectionRef.current = !selectedSessionIds.has(sessionId);
    if (contextSelectionRef.current) {
      setSelectedSessionIds(new Set([sessionId]));
    }
    setFilterMenu(null);
    setFolderMenu(null);
    setSessionMenu({ x: e.clientX, y: e.clientY, sessionId });
  };

  const closeSessionMenu = () => {
    setSessionMenu(null);
    if (!contextSelectionRef.current) return;
    contextSelectionRef.current = false;
    selectionAnchorRef.current = null;
    setSelectedSessionIds(new Set());
  };

  const onFolderContextMenu = (
    folderId: string,
    e: ReactMouseEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setFilterMenu(null);
    setSessionMenu(null);
    setFolderMenu({ x: e.clientX, y: e.clientY, folderId });
  };

  const onSessionMenuPick = (id: string) => {
    if (!sessionMenu) return;
    const sessionId = sessionMenu.sessionId;
    const sessionIds = menuSessionIds;
    const providerSessionId = menuSessions[0]?.providerSessionId;
    const archived = allMenuSessionsArchived;
    const pinned = allMenuSessionsPinned;
    closeSessionMenu();
    if (id === "reminder:cancel") {
      onCancelReminders?.(sessionIds);
      return;
    }
    if (id.startsWith("reminder:")) {
      const dueAt = reminderTime(id);
      if (dueAt != null) {
        setReminderSessionsCollapsed(false);
        saveReminderSessionsCollapsed(cwd, false);
        onSetReminders?.(sessionIds, dueAt);
      }
      return;
    }
    if (id === "pin") {
      if (sessionIds.length > 1 && onPinSessions) {
        onPinSessions(sessionIds, !pinned);
      } else {
        for (const id of sessionIds) onPinSession?.(id, !pinned);
      }
      return;
    }
    if (id === "rename") {
      setRenamingSessionId(sessionId);
      return;
    }
    if (id === "copy-harness-session-id" || id === "copy-monocode-session-id") {
      const value =
        id === "copy-harness-session-id" ? providerSessionId : sessionId;
      if (value) {
        void copyText(value).catch((error) => {
          console.error("Failed to copy session ID:", error);
        });
      }
      return;
    }
    if (id === "link-work-item") {
      setLinkingSession(menuSessions[0] ?? null);
      return;
    }
    if (id === "folder-new") {
      const { folders, id: createdId } = createFolderWithSessions(
        sessionFolders,
        sessionIds,
      );
      if (!createdId) return;
      commitSessionFolders(folders);
      setRenamingFolderId(createdId);
      return;
    }
    if (id.startsWith("folder-add:")) {
      const folderId = id.slice("folder-add:".length);
      const folders = sessionIds.reduce(
        (current, id) => addSessionToFolder(current, folderId, id),
        sessionFolders,
      );
      commitSessionFolders(setFolderCollapsed(folders, folderId, false));
      return;
    }
    if (id === "folder-remove") {
      commitSessionFolders(
        sessionIds.reduce(
          (current, id) => removeSessionFromFolder(current, id),
          sessionFolders,
        ),
      );
      return;
    }
    if (id === "archive") {
      if (sessionIds.length > 1 && onArchiveSessions) {
        onArchiveSessions(sessionIds, !archived);
      } else {
        for (const id of sessionIds) onArchiveSession?.(id, !archived);
      }
      return;
    }
    if (id === "delete") {
      if (sessionIds.length > 1 && onDeleteSessions) {
        onDeleteSessions(sessionIds);
      } else {
        for (const id of sessionIds) onDeleteSession?.(id);
      }
    }
  };

  const onFolderMenuPick = (id: string) => {
    if (!folderMenu) return;
    const folderId = folderMenu.folderId;
    setFolderMenu(null);
    if (id === "rename") {
      setRenamingFolderId(folderId);
      return;
    }
    if (id === "ungroup") {
      commitSessionFolders(dissolveFolder(sessionFolders, folderId));
    }
  };

  const onFolderColorChange = (colorIndex: number | null) => {
    if (!folderMenu) return;
    commitSessionFolders(
      setFolderColor(sessionFolders, folderMenu.folderId, colorIndex),
    );
  };

  const onFolderCustomColorChange = (color: string) => {
    if (!folderMenu) return;
    commitSessionFolders(
      setFolderCustomColor(sessionFolders, folderMenu.folderId, color),
    );
  };

  const onSessionListDrop = (
    draggedId: string,
    target: SessionListDropTarget,
  ) => {
    const { folders, createdId } = applySessionListDrop(
      sessionFolders,
      draggedId,
      target,
    );
    if (folders === sessionFolders) return;
    commitSessionFolders(folders);
    if (createdId) setRenamingFolderId(createdId);
  };

  const isSessionDrop = (kind: "folder" | "session", id: string) =>
    sessionDrop?.kind === kind && sessionDrop.id === id;

  const onSessionCardSelect = (
    sessionId: string,
    event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean },
  ) => {
    contextSelectionRef.current = false;
    setSessionMenu(null);
    if (event.shiftKey) {
      const visibleIds = sessionListNavigationIds(
        sessionListEntries,
        searchNarrowed,
      );
      if (
        selectionAnchorRef.current &&
        !visibleIds.includes(selectionAnchorRef.current)
      ) {
        selectionAnchorRef.current = null;
      }
      const anchor =
        selectionAnchorRef.current ?? activeListedSessionId ?? sessionId;
      const start = visibleIds.indexOf(anchor);
      const end = visibleIds.indexOf(sessionId);
      const range =
        start < 0 || end < 0
          ? [sessionId]
          : visibleIds.slice(Math.min(start, end), Math.max(start, end) + 1);
      selectionAnchorRef.current = start < 0 ? sessionId : anchor;
      setSelectedSessionIds(
        (current) =>
          new Set(
            event.ctrlKey || event.metaKey ? [...current, ...range] : range,
          ),
      );
      return;
    }
    selectionAnchorRef.current = sessionId;
    if (event.ctrlKey || event.metaKey) {
      const next = toggleSessionSelection(selectedSessionIds, sessionId);
      if (next.size === 0) selectionAnchorRef.current = null;
      setSelectedSessionIds(next);
      return;
    }
    setSelectedSessionIds(new Set());
    setDrawerOpen(false);
    onSelectSession(sessionId);
  };

  // Cards are memoized. Their handlers go through one stable set that calls
  // the latest version, so a sidebar render no longer re-renders every card.
  const cardHandlers = useRef({
    onSessionCardSelect,
    onOpenInboxItem,
    onPrefetchSession,
    onPlaceSessionOnPane,
    onSessionListDrop,
    onSessionContextMenu,
    onArchiveSession,
    setRenamingSessionId,
    onDeleteSession,
  });
  cardHandlers.current = {
    onSessionCardSelect,
    onOpenInboxItem,
    onPrefetchSession,
    onPlaceSessionOnPane,
    onSessionListDrop,
    onSessionContextMenu,
    onArchiveSession,
    setRenamingSessionId,
    onDeleteSession,
  };
  const cardActions = useMemo(
    () => ({
      select: (
        sessionId: string,
        event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean },
      ) => cardHandlers.current.onSessionCardSelect(sessionId, event),
      openWorkItem: (item: LinkedWorkItem, sessionId: string) =>
        cardHandlers.current.onOpenInboxItem?.(item, sessionId),
      prefetch: (sessionId: string) =>
        cardHandlers.current.onPrefetchSession?.(sessionId),
      placeOnPane: (sessionId: string, targetId: string, edge: PaneEdge) =>
        cardHandlers.current.onPlaceSessionOnPane?.(sessionId, targetId, edge),
      listDrop: (draggedId: string, target: SessionListDropTarget) =>
        cardHandlers.current.onSessionListDrop(draggedId, target),
      contextMenu: (sessionId: string, e: ReactMouseEvent<HTMLDivElement>) =>
        cardHandlers.current.onSessionContextMenu(sessionId, e),
      archive: (sessionId: string, archived: boolean) =>
        cardHandlers.current.onArchiveSession?.(sessionId, archived),
      rename: (sessionId: string) =>
        cardHandlers.current.setRenamingSessionId(sessionId),
      delete: (sessionId: string) =>
        cardHandlers.current.onDeleteSession?.(sessionId),
    }),
    [],
  );

  const sessionInsertMotion = useRef<SessionInsertMotion>({
    cwd: "",
    seen: new Set(),
  });
  // Runs after the rows' mount effects: a project's first paint never animates,
  // and rows that mount later (drawer opened, folder expanded) are not new.
  useLayoutEffect(() => {
    const motion = sessionInsertMotion.current;
    motion.cwd = cwd;
    for (const session of listedSessions) motion.seen.add(session.id);
  });

  // A session row, with the sessions it started hanging off a rail below it.
  const renderSessionCard = (session: SessionSummary, compact = false) => {
    const started = startedSessions.byParent.get(session.id);
    if (!started?.length) return renderSessionRow(session, compact);
    // Open while the thread or one of its sessions is the one in view, chosen
    // or working, as an orchestrator's agents are.
    const inPlay = (id: string) =>
      id === highlightedSessionId ||
      selectedSessionIds.has(id) ||
      listedBusySessionIds.has(id);
    const open =
      inPlay(session.id) || started.some((child) => inPlay(child.id));
    const card = renderSessionRow(session, compact, {
      startedCount: started.length,
      startedOpen: open,
      startedInView: started.some(
        (child) =>
          child.id === highlightedSessionId || selectedSessionIds.has(child.id),
      ),
    });
    return (
      <>
        {card}
        {/* The rail drops from under the row's mark, as an orchestrator's
            agents do. New launches grow in under it; the whole rail does
            when it is the first. */}
        <RevealHeight
          className="ml-2.5"
          data-started-sessions={session.id}
          open={open}
          animateIn={started.every((child) => freshStarted.has(child.id))}
        >
          <div className="pt-1">
            {started.map((child) => (
              <RevealHeight
                key={child.id}
                className="zen-phase-step orchestration-tree-step"
                animateIn={
                  freshStarted.has(child.id) &&
                  !started.every((other) => freshStarted.has(other.id))
                }
              >
                {renderSessionRow(child, compact, { nested: true })}
              </RevealHeight>
            ))}
          </div>
        </RevealHeight>
      </>
    );
  };

  const renderSessionRow = (
    session: SessionSummary,
    compact = false,
    {
      nested = false,
      startedCount = 0,
      startedOpen = false,
      startedInView = false,
    }: {
      nested?: boolean;
      startedCount?: number;
      startedOpen?: boolean;
      startedInView?: boolean;
    } = {},
  ) =>
    renamingSessionId === session.id && onRenameSession ? (
      <SessionRenameRow
        session={session}
        isActive={session.id === highlightedSessionId}
        needsApproval={listedApprovalSessionIds.has(session.id)}
        onCommit={(title) => {
          onRenameSession(session.id, title);
          setRenamingSessionId(null);
        }}
        onCancel={() => setRenamingSessionId(null)}
      />
    ) : (
      <SessionCard
        session={session}
        isActive={session.id === highlightedSessionId}
        isSelected={selectedSessionIds.has(session.id)}
        busy={listedBusySessionIds.has(session.id)}
        done={unseenFinishedIds.has(session.id)}
        linkedUpdate={linkedSessionUpdateIds.has(session.id)}
        needsApproval={listedApprovalSessionIds.has(session.id)}
        dropTarget={isSessionDrop("session", session.id)}
        compact={compact}
        dense={inset}
        nested={nested}
        startedCount={startedCount}
        startedOpen={startedOpen}
        startedInView={startedInView}
        now={now}
        onSelect={cardActions.select}
        onOpenWorkItem={
          onOpenInboxItem && !remoteProject
            ? cardActions.openWorkItem
            : undefined
        }
        onPrefetch={onPrefetchSession ? cardActions.prefetch : undefined}
        onPlaceOnPane={
          onPlaceSessionOnPane ? cardActions.placeOnPane : undefined
        }
        onListDrop={
          reminderIds.has(session.id) ? undefined : cardActions.listDrop
        }
        onListDropTargetChange={setSessionDrop}
        onContextMenu={cardActions.contextMenu}
        onArchive={onArchiveSession ? cardActions.archive : undefined}
        onRename={onRenameSession ? cardActions.rename : undefined}
        onDelete={onDeleteSession ? cardActions.delete : undefined}
      />
    );

  const onSessionFiltersChange = (next: SessionSidebarFilters) => {
    setSessionFilters(next);
    saveSessionSidebarFilters(next);
  };

  const onFilterButtonClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (filterMenu) {
      setFilterMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setSessionMenu(null);
    setFolderMenu(null);
    setFilterMenu({
      x: rect.right - 228,
      y: rect.bottom + 2,
    });
  };

  const sessionSearchInput = (
    <input
      ref={searchInputRef}
      type="text"
      value={searchQuery}
      placeholder="Search conversations..."
      aria-label="Search conversations"
      spellCheck={false}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      onChange={(event) => setSearchQuery(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        if (searchQuery) {
          setSearchQuery("");
        }
      }}
      className="h-full w-full min-w-0 rounded-md bg-transparent py-0 pl-7 pr-2 text-[12px] text-content outline-none placeholder:text-content/35"
    />
  );

  const onTabPick = (itemId: SidebarTab) => {
    onTabChange(itemId);
  };

  const onCompactTabPick = (itemId: SidebarTab) => {
    if (drawerMode) {
      setDrawerOpen(!(drawerVisible && tab === itemId));
    }
    onTabChange(itemId);
  };

  const changeAdditions = changeStats?.additions ?? 0;
  const changeDeletions = changeStats?.deletions ?? 0;
  const hasChanges = (changeStats?.files ?? 0) > 0;
  const hasUnseenFinished = listedSessions.some((session) =>
    unseenFinishedIds.has(session.id),
  );
  const hasChangeStats = changeAdditions > 0 || changeDeletions > 0;
  const changesLabel = hasChangeStats
    ? [
        "Changes",
        changeAdditions > 0 ? `+${changeAdditions}` : "",
        changeDeletions > 0 ? `-${changeDeletions}` : "",
      ]
        .filter(Boolean)
        .join(" ")
    : "Changes";

  const workspaceTabItems = visibleTabs.map((itemId) => {
    const active = tab === itemId;
    const isChangesTab = itemId === "changes";
    return (
      <div
        key={itemId}
        ref={(el) => sortable.setItemRef(itemId, el)}
        className="reorder-item workspace-tab relative flex min-w-0 flex-1 touch-none items-stretch"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          sortable.onItemPointerDown(itemId, event);
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={active}
          aria-label={isChangesTab ? changesLabel : undefined}
          data-tauri-drag-region="false"
          onClick={() => {
            if (sortable.consumeClick()) return;
            onTabPick(itemId);
          }}
          className={`flex h-6 min-w-0 flex-1 items-center justify-center self-center rounded-md px-2 text-[12px] leading-none ${
            active ? "bg-selection text-content" : "text-content/50"
          }`}
        >
          {isChangesTab && hasChangeStats ? (
            <DiffStat additions={changeAdditions} deletions={changeDeletions} />
          ) : (
            <span className="block truncate leading-label">
              {TAB_LABELS[itemId]}
            </span>
          )}
        </button>
      </div>
    );
  });

  const projectLabel = useProjectLabel(cwd);
  const [insetInboxMenu, setInsetInboxMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const insetInboxTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!inset || !panelOpen || !sidebarAvailable) setInsetInboxMenu(null);
  }, [inset, panelOpen, sidebarAvailable]);
  const headerProjectMenu = useProjectMenu({
    onRemoveProject,
    onRelinkProject,
    onOpenNotificationSettings,
    onOpen: () => setInsetInboxMenu(null),
    // Only the inset layout uses this menu, and it has no project rail.
    railOptions: false,
  });
  // The inset layout names the project here, with its settings and the
  // project and worktree pickers in a menu below it.
  const headerProject = inset
    ? {
        name: projectLabel,
        icon: (
          <CurrentProjectIcon
            cwd={cwd}
            busy={projectPathBusy(busyProjectPaths, cwd)}
            mascotClassName="size-2.5"
          />
        ),
        onOpenSettings,
        settingsShortcut: `${MOD},`,
        keepOpen: headerProjectMenu.isActive,
        // The right-click project menu, as a flyout level with its row.
        onOpenProjectSettings: (row: HTMLElement) => {
          const rect = row.getBoundingClientRect();
          headerProjectMenu.open(cwd, rect.right, rect.top - 8, row);
        },
        onContextMenu: (x: number, y: number, trigger: HTMLElement) =>
          headerProjectMenu.open(cwd, x, y, trigger),
        onCloseProjectSettings: headerProjectMenu.close,
        projectSettingsOpen: headerProjectMenu.isOpen,
        renderProjectPicker: onSelectProject
          ? ({ anchor, layer, attributes, onClose }: ProjectMenuFlyout) => (
              <ProjectPickerPopover
                anchor={anchor}
                flyout={{ layer, attributes }}
                projects={pickerProjects(recents, cwd)}
                currentProject={cwd}
                onDismiss={onClose}
                onSelectProject={onSelectProject}
                onOpenProject={onOpenProject}
                onProjectContextMenu={headerProjectMenu.open}
                projectMenuActive={headerProjectMenu.isActive}
              />
            )
          : undefined,
      }
    : undefined;
  // The inset sidebar's spaces: the projects in the rail's order, the same
  // one Project: Previous / Next steps through.
  const spaceProjects = useMemo(
    () =>
      inset ? projectRailItems(recents, cwd).map((item) => item.path) : [],
    [inset, recents, cwd],
  );
  const swipeDestination = useRef<{ from: string; to: string } | null>(null);
  const onSwipeProject = useCallback(
    (path: string) => {
      swipeDestination.current = { from: cwd, to: path };
      onSelectProject?.(path);
    },
    [cwd, onSelectProject],
  );
  const projectSwipeRef = useProjectSwipe(inset, {
    cwd,
    projects: spaceProjects,
    onSelectProject: onSelectProject ? onSwipeProject : undefined,
  });
  const setSidebarRef = useCallback(
    (el: HTMLElement | null) => {
      resize.setPaneRef(el);
      projectSwipeRef(el);
    },
    [resize.setPaneRef, projectSwipeRef],
  );
  // Projects the rail never placed fall back to most-recent-first, which
  // reshuffles the spaces on every switch. The rail is not mounted in this
  // layout to save its order, so the spaces pin down whatever they show.
  useEffect(() => {
    if (!inset || !spaceProjects.length) return;
    const stored = loadProjectRailOrder();
    const unplaced = spaceProjects.some(
      (path) => !stored.some((saved) => sameProjectPath(saved, path)),
    );
    if (unplaced) saveProjectRailOrder(spaceProjects);
  }, [inset, spaceProjects]);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const previousSpace = useRef(cwd);
  // The outgoing project's header and list, copied while they are still on
  // screen, so they can be pushed away as the new ones arrive.
  const outgoingSpace = useRef<{
    to: string;
    nodes: { node: HTMLElement; scrollTop: number }[];
  } | null>(null);
  if (
    inset &&
    !sameProjectPath(previousSpace.current, cwd) &&
    outgoingSpace.current?.to !== cwd
  ) {
    outgoingSpace.current = {
      to: cwd,
      nodes: slideRefs.current.flatMap((el) => {
        if (!el?.isConnected) return [];
        const node = el.cloneNode(true) as HTMLElement;
        // A slide still holding the live copy hidden must not hide this one.
        node.style.opacity = "";
        return [{ node, scrollTop: el.scrollTop }];
      }),
    };
  }
  const spaceProjectsRef = useRef(spaceProjects);
  spaceProjectsRef.current = spaceProjects;
  const spaceSlide = useRef<{
    direction: number;
    swipe: boolean;
    overlay: HTMLDivElement | null;
    started: boolean;
    timer?: number;
    animations: Animation[];
  } | null>(null);
  const endSpaceSlide = useCallback(() => {
    const slide = spaceSlide.current;
    if (!slide) return;
    spaceSlide.current = null;
    window.clearTimeout(slide.timer);
    for (const animation of slide.animations) animation.cancel();
    slide.overlay?.remove();
    for (const el of slideRefs.current) if (el) el.style.opacity = "";
  }, []);
  // The push itself: both projects move the sidebar's full width together,
  // the old one fading out as the new one fades in.
  const startSpaceSlide = useCallback(() => {
    const slide = spaceSlide.current;
    if (!slide || slide.started) return;
    slide.started = true;
    window.clearTimeout(slide.timer);
    const aside = slideRefs.current[0]?.closest("aside");
    const distance = aside?.clientWidth ?? 240;
    const timing = slide.swipe
      ? { duration: 180, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      : { duration: 440, easing: "cubic-bezier(0.4, 0, 0.2, 1)" };
    for (const el of slideRefs.current) {
      if (!el || typeof el.animate !== "function") continue;
      el.style.opacity = "";
      slide.animations.push(
        el.animate(
          [
            {
              transform: `translateX(${slide.direction * distance}px)`,
              opacity: 0,
            },
            { transform: "none", opacity: 1 },
          ],
          timing,
        ),
      );
    }
    for (const node of slide.overlay?.children ?? []) {
      slide.animations.push(
        (node as HTMLElement).animate(
          [
            { transform: "none", opacity: 1 },
            {
              transform: `translateX(${-slide.direction * distance}px)`,
              opacity: 0,
            },
          ],
          { ...timing, fill: "forwards" },
        ),
      );
    }
    void Promise.all(slide.animations.map((animation) => animation.finished))
      .then(() => {
        if (spaceSlide.current === slide) endSpaceSlide();
      })
      .catch(() => undefined);
  }, [endSpaceSlide]);
  // Switching projects slides the sidebar the way the spaces run, like Zen's
  // workspaces: moving right, the old project leaves to the left as the new
  // one comes in from the right, and the reverse moving left.
  useLayoutEffect(() => {
    const from = previousSpace.current;
    previousSpace.current = cwd;
    const outgoing = outgoingSpace.current;
    outgoingSpace.current = null;
    if (sameProjectPath(from, cwd)) return;
    const destination = swipeDestination.current;
    swipeDestination.current = null;
    const swipe =
      !!destination &&
      sameProjectPath(destination.from, from) &&
      sameProjectPath(destination.to, cwd);
    const step = projectStep;
    projectStep = null;
    if (!inset) return;
    endSpaceSlide();
    const spaces = spaceProjectsRef.current;
    const fromIndex = spaces.findIndex((path) => sameProjectPath(path, from));
    const toIndex = spaces.findIndex((path) => sameProjectPath(path, cwd));
    if (fromIndex < 0 || toIndex < 0) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (slideRefs.current.some((el) => el && typeof el.animate !== "function"))
      return;
    // The copies sit on an overlay over the sidebar, each where its live
    // counterpart now is, covering it until the push starts.
    const aside = slideRefs.current[0]?.closest("aside");
    let overlay: HTMLDivElement | null = null;
    if (aside && outgoing?.nodes.length) {
      overlay = document.createElement("div");
      overlay.setAttribute("aria-hidden", "true");
      overlay.inert = true;
      overlay.className =
        "pointer-events-none absolute inset-0 z-20 overflow-hidden";
      const asideRect = aside.getBoundingClientRect();
      outgoing.nodes.forEach(({ node, scrollTop }, index) => {
        const live = slideRefs.current[index];
        if (!live) return;
        const rect = live.getBoundingClientRect();
        Object.assign(node.style, {
          position: "absolute",
          left: `${rect.left - asideRect.left}px`,
          top: `${rect.top - asideRect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        });
        overlay!.append(node);
        node.scrollTop = scrollTop;
      });
      aside.append(overlay);
    }
    // Clicks and shortcuts can wait for first-load sessions. A swipe starts
    // immediately so disk/network latency does not hold the gesture still.
    for (const el of slideRefs.current) if (el) el.style.opacity = "0";
    spaceSlide.current = {
      // A step past either end wraps around but keeps moving the same way.
      direction:
        step && sameProjectPath(step.to, cwd)
          ? step.direction
          : toIndex > fromIndex
            ? 1
            : -1,
      overlay,
      swipe,
      started: false,
      animations: [],
      timer: swipe ? undefined : window.setTimeout(startSpaceSlide, 400),
    };
    if (swipe) startSpaceSlide();
  }, [cwd, inset, endSpaceSlide, startSpaceSlide]);
  useLayoutEffect(() => {
    if (spaceSlide.current && !pendingFirstLoad) startSpaceSlide();
  }, [cwd, pendingFirstLoad, startSpaceSlide]);
  useEffect(() => endSpaceSlide, [endSpaceSlide]);

  const workspaceHeader = (
    <div
      ref={(el) => {
        slideRefs.current[0] = el;
      }}
      // Inset, it sits just under the title bar, so it keeps less above the
      // project button than below it, and its search icon lines up with the
      // sessions' filter and times.
      className={`flex shrink-0 select-none items-center gap-1 pl-3${
        inset ? " h-[39px] pb-px pr-3" : " h-10 border-b border-stroke pr-1.5"
      }`}
      data-tauri-drag-region="deep"
    >
      <div className="flex min-w-0 flex-1 items-center">
        {(headerProject || !remoteProject) && cwd && cwd !== "~" ? (
          <SidebarWorktreeSwitcher
            worktrees={!remoteProject}
            cwd={cwd}
            tabStats={worktreeTabStats}
            onSelect={onSelectWorkspace}
            pending={workspaceSwitchPending}
            switchError={workspaceSwitchError}
            project={headerProject}
          />
        ) : (
          <span className="min-w-0 truncate text-sm font-medium leading-tight">
            Workspace
          </span>
        )}
      </div>
      {/* Inset, a new session is the + at the end of the title bar's tabs. */}
      <WorkspaceTitleActions
        onSearch={onGoToFile}
        onNew={inset ? undefined : onNew}
      />
      {headerProjectMenu.element}
    </div>
  );

  // The inset list names its loose sessions like the groups above them, and
  // carries the filter the search row holds elsewhere.
  const importExternalButton =
    onImportExternal && !remoteProject ? (
      <SessionsHeaderButton
        label="Import external CLI session"
        onClick={onImportExternal}
      >
        <Clock className="size-3" strokeWidth={1.75} />
      </SessionsHeaderButton>
    ) : null;
  const sessionsFilterButton = (
    <SessionsHeaderButton
      label="Filter sessions"
      active={filtersActive}
      open={!!filterMenu}
      hasPopup
      onClick={onFilterButtonClick}
    >
      <ListFilter className="size-3" strokeWidth={1.75} />
    </SessionsHeaderButton>
  );
  // Stands in for the date labels when no loose session is listed, so the
  // filter stays reachable.
  const sessionsLabel = inset ? (
    <SidebarSectionLabel label="Sessions">
      {importExternalButton}
      {sessionsFilterButton}
    </SidebarSectionLabel>
  ) : null;

  const navList = inset ? (
    <SidebarNavList
      search={
        onSearch ? { active: searchActive, onClick: onSearch } : undefined
      }
      items={[
        onOpenInbox && {
          label: "Inbox",
          icon: Inbox,
          active: inboxActive,
          dot: inboxUnseen,
          onClick: onOpenInbox,
          onOpenContextMenu: (x, y) => {
            headerProjectMenu.close();
            insetInboxTrigger.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            setInsetInboxMenu({ x, y });
          },
        },
        notesEnabled &&
          onOpenNotes && {
            label: "Notes",
            icon: StickyNote,
            active: notesActive,
            onClick: onOpenNotes,
          },
        onOpenAutomations && {
          label: "Automations",
          icon: Zap,
          active: automationsActive,
          onClick: onOpenAutomations,
        },
      ]}
    />
  ) : null;

  const filesPane = (
    <div
      className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
        paneTab === "files" ? "" : "hidden"
      }`}
    >
      {filesSearchOpen ? (
        <ProjectSearch
          cwd={gitRoot}
          focusToken={searchFocusToken}
          onOpenFile={onOpenFile}
          onClose={() => onFilesSearchOpenChange(false)}
        />
      ) : cwd && cwd !== "~" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {explorer.current ? (
            <FileTree
              key={explorer.current.cwd}
              cwd={explorer.current.cwd}
              compactHeader={inset}
              rootLabel={explorer.current.rootLabel}
              onOpenFile={onOpenFile}
              onOpenTerminal={remoteProject ? undefined : onOpenTerminal}
              onFileMoved={onFileMoved}
              onFileDeleted={onFileDeleted}
              onSearch={onOpenFilesSearch}
              onRelinkProject={
                !remoteProject && onRelinkProject
                  ? () => onRelinkProject(explorer.current!.cwd)
                  : undefined
              }
              gitStatuses={gitStatuses}
            />
          ) : null}
        </div>
      ) : (
        <p className="px-3 py-2 text-[12px] text-content/50">
          No project folder
        </p>
      )}
    </div>
  );
  const changesPane = (
    <>
      {paneTab === "changes" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <SourceControl
            cwd={gitRoot}
            enabled={panesOpen}
            showGraph={!inset}
            compactHeader={inset}
            textHarness={textHarness}
            selectedPath={selectedDiffPath}
            selectedKind={selectedDiffKind}
            selectedSha={selectedCommitSha}
            onOpenFile={
              onOpenDiff ??
              ((path) => onOpenFile(path, undefined, { exact: true }))
            }
            onOpenAllChanges={onOpenAllChanges ?? (() => {})}
            onOpenCommit={onOpenCommit ?? (() => {})}
          />
        </div>
      ) : null}
    </>
  );

  const graphPane = paneHost && paneTab === "graph" ? (
    <div
      role="tabpanel"
      aria-label="History"
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <GitHistoryGraph
        cwd={gitRoot}
        enabled={panesOpen}
        selectedSha={selectedCommitSha}
        onOpenCommit={onOpenCommit ?? (() => {})}
      />
    </div>
  ) : null;

  const sidebarContent = (
    <aside
      ref={setSidebarRef}
      // The inset card's own edge separates it from the sidebar.
      className={`relative flex h-full min-h-0 shrink-0 flex-col${
        inset
          ? " inset-sidebar overflow-x-clip"
          : " body-glass border-r border-stroke"
      }`}
    >
      {/* The inset layout keeps the open-rail header either way: its menu
          switches projects. */}
      {railVisible || inset ? (
        <>
          {workspaceHeader}
          {/* The inset sidebar has no tabs: the project tools live in the
              right panel. */}
          {inset ? null : (
            <div
              role="tablist"
              aria-label="Workspace"
              className="flex h-9 shrink-0 items-center gap-px border-b border-stroke px-2"
            >
              {workspaceTabItems}
            </div>
          )}
        </>
      ) : (
        <>
          {titleBarAbove ? null : (
            <div
              className="flex h-10 shrink-0 select-none items-center border-b border-stroke pr-1.5"
              data-tauri-drag-region="deep"
            >
              {trafficLightsVisible ? <div className="w-[78px] shrink-0" /> : null}
              <DevModeSlot />
              <TabVisitNav
                canGoBack={canGoBack}
                canGoForward={canGoForward}
                onGoBack={onGoBack}
                onGoForward={onGoForward}
                onTogglePanel={
                  compactProjectRail ? undefined : onToggleProjectRail
                }
              />
            </div>
          )}
          {compactRailVisible ? workspaceHeader : null}
          {onSelectProject && !compactRailVisible ? (
            <SidebarProjectPicker
              cwd={cwd}
              recents={recents}
              busy={projectPathBusy(busyProjectPaths, cwd)}
              onSelectProject={onSelectProject}
              onOpenProject={onOpenProject}
              onRemoveProject={onRemoveProject}
              onNew={onNew}
              onSearch={onSearch}
              onOpenInbox={onOpenInbox}
              onOpenNotificationSettings={onOpenNotificationSettings}
              onOpenNotes={notesEnabled ? onOpenNotes : undefined}
              onOpenAutomations={onOpenAutomations}
              searchActive={searchActive}
              inboxActive={inboxActive}
              notesActive={notesActive}
              automationsActive={automationsActive}
              inboxUnseen={inboxUnseen}
            />
          ) : null}
          {!compactRailVisible ? (
            <div
              role="tablist"
              aria-label="Workspace"
              className="flex h-9 shrink-0 items-center gap-px overflow-visible border-b border-stroke px-2"
            >
              {workspaceTabItems}
            </div>
          ) : null}
        </>
      )}
      <>
        {paneHost ? null : filesPane}
        {tab === "sessions" && cwd && cwd !== "~" && !inset ? (
          <div className="flex h-9 shrink-0 items-center gap-1 border-b border-stroke px-2">
            <div className="relative flex h-7 min-w-0 flex-1 items-center">
              <Search className="pointer-events-none absolute left-2 size-3 shrink-0 opacity-50" />
              {sessionSearchInput}
            </div>
            {importExternalButton}
            <SessionsHeaderButton
              label="Filter sessions"
              active={filtersActive}
              open={!!filterMenu}
              hasPopup
              onClick={onFilterButtonClick}
            >
              <ListFilter className="size-3" strokeWidth={1.75} />
            </SessionsHeaderButton>
          </div>
        ) : null}
        <div
          ref={(el) => {
            sessionsLock(el);
            sessionsScrollRef.current = el;
            slideRefs.current[1] = el;
          }}
          className={`sidebar-session-scroll min-h-0 flex-1 overflow-y-auto overscroll-none ${
            tab === "sessions" ? "" : "hidden"
          }`}
          // Marks a scrolled list straight on the element, so the header's
          // fade comes and goes without re-rendering the rows.
          onScroll={
            inset
              ? (event) =>
                  event.currentTarget.toggleAttribute(
                    "data-scrolled",
                    event.currentTarget.scrollTop > 0,
                  )
              : undefined
          }
        >
          {navList}
          {/* The project's Monos, above its folders. */}
          {inset && railPulseAgents && inProject ? (
            <PulseAgentRailSection {...railPulseAgents} project={cwd} />
          ) : null}
          {!cwd || cwd === "~" ? (
            <div className="px-3 py-2 text-[12px] text-content/50">
              <p>No project folder</p>
              {inset && onOpenProject ? (
                <button
                  type="button"
                  onClick={onOpenProject}
                  className="mt-2 flex items-center gap-1.5 rounded-md bg-content/5 px-2 py-1.5 text-content/70 hover:bg-content/10 hover:text-content"
                >
                  <Plus className="size-3.5" strokeWidth={1.75} />
                  Open project
                </button>
              ) : null}
            </div>
          ) : (
            <div>
              {/*
              A project's first load stays deliberately blank. The listing is
              served from a covering index and resolves within a frame or two,
              so a placeholder only ever flashed — reading as a glitch rather
              than as progress. This is checked before the empty state so that
              cannot claim "No sessions yet" before the rows have landed.
            */}
              {pendingFirstLoad ? null : status === "error" &&
                projectSessions.length === 0 ? (
                <p className="px-3 py-2 text-[12px] text-content/50">
                  Couldn’t load sessions
                </p>
              ) : visibleSessions.length === 0 ? (
                // Inset like the list it stands in for, so the label and
                // its text line up with the sections above.
                <div className={inset ? "px-2 pt-1" : undefined}>
                  {sessionsLabel}
                  {/* A narrowed-down result is a transient answer to what the user
                    just typed, so it stays a quiet line of text. Only the genuine
                    "this project has nothing in it" case earns the illustration. */}
                  {narrowedByUser ? (
                    <p
                      className={`${inset ? "px-2" : "px-3"} py-2 text-[12px] text-content/50`}
                    >
                      {searchNarrowed
                        ? "No matching sessions"
                        : "No sessions match these filters"}
                    </p>
                  ) : remoteProject && !remote.machine ? (
                    <p
                      className={`${inset ? "px-2" : "px-3"} py-2 text-[12px] text-content/45`}
                    >
                      This project’s machine isn’t connected on this computer.
                    </p>
                  ) : (
                    <SessionsEmpty message="Sessions you start will show up here" />
                  )}
                </div>
              ) : (
                <ul
                  data-session-list
                  className={`flex flex-col pb-10 ${
                    inset ? "gap-px px-2 pt-1" : "gap-0.5 p-1.5"
                  }`}
                >
                  {sessionListEntries.map((entry, index) => {
                    if (entry.kind === "pinned" || entry.kind === "reminders") {
                      const isReminders = entry.kind === "reminders";
                      const expanded = searchNarrowed || !entry.collapsed;
                      const beforeUngrouped =
                        sessionListEntries[index + 1]?.kind === "session";
                      const groupItem = (
                        <li
                          key={`${entry.kind}-sessions`}
                          data-pinned-sessions={isReminders ? undefined : ""}
                          data-reminder-sessions={isReminders ? "" : undefined}
                          className={`relative ${
                            inset
                              ? groupFollows(index)
                                ? "mb-0.5"
                                : "mb-3"
                              : expanded || beforeUngrouped
                                ? "mb-1.5"
                                : ""
                          }`}
                        >
                          <div
                            className={
                              inset
                                ? ""
                                : "overflow-hidden rounded-md bg-content/5"
                            }
                          >
                            <FolderRow
                              folder={
                                isReminders
                                  ? {
                                      name: "Reminders",
                                      customColor: REMINDERS_COLOR,
                                    }
                                  : { name: "Pinned" }
                              }
                              sessions={entry.sessions}
                              expanded={expanded}
                              dense={inset}
                              dropTarget={false}
                              busy={entry.sessions.some((session) =>
                                listedBusySessionIds.has(session.id),
                              )}
                              done={entry.sessions.some((session) =>
                                unseenFinishedIds.has(session.id),
                              )}
                              needsApproval={entry.sessions.some((session) =>
                                listedApprovalSessionIds.has(session.id),
                              )}
                              groupIcon={
                                isReminders ? (
                                  <Clock
                                    className={inset ? "size-4" : "size-3.5"}
                                    strokeWidth={1.75}
                                  />
                                ) : (
                                  <Pin
                                    className={
                                      inset ? "size-4" : "size-3.5 text-content"
                                    }
                                    strokeWidth={1.75}
                                  />
                                )
                              }
                              onToggle={() => {
                                if (searchNarrowed) return;
                                const collapsed = !entry.collapsed;
                                if (isReminders) {
                                  setReminderSessionsCollapsed(collapsed);
                                  saveReminderSessionsCollapsed(cwd, collapsed);
                                  return;
                                }
                                setPinnedSessionsCollapsed(collapsed);
                                savePinnedSessionsCollapsed(cwd, collapsed);
                              }}
                            />
                            {expanded ? (
                              <ul
                                className={`flex flex-col gap-px ${
                                  inset ? "pt-px" : "p-1"
                                }`}
                              >
                                {entry.sessions.map((session) => (
                                  <SessionListItem
                                    key={session.id}
                                    session={session}
                                    cwd={cwd}
                                    motion={sessionInsertMotion}
                                  >
                                    {renderSessionCard(session, true)}
                                  </SessionListItem>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        </li>
                      );
                      return inset && index === firstGroupIndex ? (
                        <Fragment key={`${entry.kind}-sessions`}>
                          <li className="list-none">
                            <SidebarSectionLabel label="Folders" />
                          </li>
                          {groupItem}
                        </Fragment>
                      ) : (
                        groupItem
                      );
                    }
                    if (entry.kind === "folder") {
                      const expanded =
                        searchNarrowed || !entry.folder.collapsed;
                      const shellFill = folderShellFill(
                        entry.folder.colorIndex,
                        entry.folder.customColor,
                      );
                      const folderIndex = visibleFolderIds.indexOf(
                        entry.folder.id,
                      );
                      const beforeUngrouped =
                        sessionListEntries[index + 1]?.kind === "session";
                      const draggingFolder =
                        folderSortable.draggingId === entry.folder.id;
                      const showFolderDropStart =
                        folderSortable.draggingId &&
                        folderSortable.toIndex === folderIndex &&
                        folderSortable.fromIndex !== null &&
                        folderSortable.toIndex < folderSortable.fromIndex;
                      const showFolderDropEnd =
                        folderSortable.draggingId &&
                        folderSortable.toIndex === folderIndex &&
                        folderSortable.fromIndex !== null &&
                        folderSortable.toIndex > folderSortable.fromIndex;
                      const folderItem = (
                        <li
                          key={entry.folder.id}
                          ref={(el) =>
                            folderSortable.setItemRef(entry.folder.id, el)
                          }
                          data-session-folder={entry.folder.id}
                          className={`relative ${
                            inset
                              ? groupFollows(index)
                                ? "mb-0.5"
                                : "mb-3"
                              : expanded || beforeUngrouped
                                ? "mb-1.5"
                                : ""
                          } ${draggingFolder ? "opacity-40" : ""}`}
                        >
                          {showFolderDropStart ? (
                            <div className="pointer-events-none absolute inset-x-1 top-0 z-20 h-0.5 rounded-full bg-accent" />
                          ) : null}
                          {showFolderDropEnd ? (
                            <div className="pointer-events-none absolute inset-x-1 bottom-0 z-20 h-0.5 rounded-full bg-accent" />
                          ) : null}
                          <div
                            className={
                              inset
                                ? ""
                                : `overflow-hidden rounded-md ${
                                    shellFill ? "" : "bg-content/5"
                                  }`
                            }
                            style={
                              shellFill && !inset
                                ? { background: shellFill }
                                : undefined
                            }
                          >
                            {renamingFolderId === entry.folder.id ? (
                              <FolderRenameRow
                                folder={entry.folder}
                                memberCount={entry.sessions.length}
                                dropTarget={isSessionDrop(
                                  "folder",
                                  entry.folder.id,
                                )}
                                onCommit={(name) => {
                                  commitSessionFolders(
                                    renameFolder(
                                      sessionFolders,
                                      entry.folder.id,
                                      name,
                                    ),
                                  );
                                  setRenamingFolderId(null);
                                }}
                                onCancel={() => setRenamingFolderId(null)}
                              />
                            ) : (
                              <FolderRow
                                folder={entry.folder}
                                sessions={entry.sessions}
                                expanded={expanded}
                                dense={inset}
                                dropTarget={isSessionDrop(
                                  "folder",
                                  entry.folder.id,
                                )}
                                busy={entry.sessions.some((session) =>
                                  listedBusySessionIds.has(session.id),
                                )}
                                done={entry.sessions.some((session) =>
                                  unseenFinishedIds.has(session.id),
                                )}
                                needsApproval={entry.sessions.some((session) =>
                                  listedApprovalSessionIds.has(session.id),
                                )}
                                onPointerDown={(event) =>
                                  folderSortable.onItemPointerDown(
                                    entry.folder.id,
                                    event,
                                  )
                                }
                                onToggle={() => {
                                  if (folderSortable.consumeClick()) return;
                                  if (searchNarrowed) return;
                                  commitSessionFolders(
                                    setFolderCollapsed(
                                      sessionFolders,
                                      entry.folder.id,
                                      !entry.folder.collapsed,
                                    ),
                                  );
                                }}
                                onContextMenu={(event) =>
                                  onFolderContextMenu(entry.folder.id, event)
                                }
                                onRename={() =>
                                  setRenamingFolderId(entry.folder.id)
                                }
                              />
                            )}
                            {expanded ? (
                              <>
                                <ul
                                  className={`flex flex-col gap-px ${
                                    inset ? "pt-px" : "p-1"
                                  }`}
                                >
                                  {entry.sessions.map((session) => (
                                    <SessionListItem
                                      key={session.id}
                                      session={session}
                                      cwd={cwd}
                                      motion={sessionInsertMotion}
                                    >
                                      {renderSessionCard(session, true)}
                                    </SessionListItem>
                                  ))}
                                </ul>
                                {onNew ? (
                                  <div
                                    className={
                                      inset
                                        ? "pt-px"
                                        : "border-t border-stroke p-1"
                                    }
                                  >
                                    <button
                                      type="button"
                                      data-no-drag
                                      data-tauri-drag-region="false"
                                      title="New session"
                                      aria-label="New session"
                                      onClick={() =>
                                        onNewInFolder(entry.folder.id)
                                      }
                                      className="relative flex w-full items-center gap-1 rounded-md border border-transparent px-2.5 py-1.5 text-left text-content/45 hover:bg-content/10 hover:text-content"
                                    >
                                      <Plus
                                        className="size-3 shrink-0"
                                        strokeWidth={1.75}
                                      />
                                      <span className="text-[13px] font-semibold leading-snug">
                                        New session
                                      </span>
                                    </button>
                                  </div>
                                ) : null}
                              </>
                            ) : null}
                          </div>
                        </li>
                      );
                      // The inset list groups its folders under one label.
                      return inset && index === firstGroupIndex ? (
                        <Fragment key={entry.folder.id}>
                          <li className="list-none">
                            <SidebarSectionLabel label="Folders" />
                          </li>
                          {folderItem}
                        </Fragment>
                      ) : (
                        folderItem
                      );
                    }
                    const item = (
                      <SessionListItem
                        key={entry.session.id}
                        session={entry.session}
                        cwd={cwd}
                        motion={sessionInsertMotion}
                      >
                        {renderSessionCard(entry.session)}
                      </SessionListItem>
                    );
                    const ageLabel = looseSessionLabels.get(index);
                    return ageLabel ? (
                      <Fragment key={entry.session.id}>
                        <li
                          className={`list-none ${
                            index === firstLooseSessionIndex ? "" : "mt-3"
                          }`}
                        >
                          <SidebarSectionLabel label={ageLabel}>
                            {index === firstLooseSessionIndex
                              ? sessionsFilterButton
                              : null}
                          </SidebarSectionLabel>
                        </li>
                        {item}
                      </Fragment>
                    ) : (
                      item
                    );
                  })}
                  {sessionsLabel && firstLooseSessionIndex < 0 ? (
                    <li className="list-none">{sessionsLabel}</li>
                  ) : null}
                  {hasMoreSessions ? (
                    <li
                      ref={loadMoreRef}
                      aria-hidden
                      className="h-px list-none"
                    />
                  ) : null}
                </ul>
              )}
            </div>
          )}
        </div>
        {paneHost ? null : changesPane}
        {showSidebarFooter ? (
          <>
            <LiveAgentsPreview
              agents={liveAgents}
              activeSessionId={activeSessionId}
              onSelect={onSelectAgent}
              bottomSpacing={compactRailVisible}
            />
            <SidebarUpdateFooter
              update={updateNotice}
              onOpenWhatsNew={onOpenWhatsNew}
              onDismissUpdate={onDismissUpdate}
            />
            <div className="flex shrink-0 flex-col gap-px p-2 empty:hidden">
              {/* Without a project, the inset header has no Settings menu. */}
              {(inset ? !inProject : !compactProjectRail) ? (
                <RailAction
                  label="Settings"
                  icon={Settings}
                  onClick={onOpenSettings}
                  shortcut={`${MOD},`}
                  ariaLabel={`Settings (${MOD},)`}
                />
              ) : null}
            </div>
          </>
        ) : null}
        {inset && onSelectProject ? (
          <ProjectSpacesBar
            projects={spaceProjects}
            cwd={cwd}
            busyProjectPaths={busyProjectPaths}
            onSelectProject={onSelectProject}
            onProjectContextMenu={headerProjectMenu.open}
          />
        ) : null}
      </>
      {insetInboxMenu ? (
        <InboxNotificationMenu
          {...insetInboxMenu}
          projectPaths={[...collectRailProjects(recents, cwd).keys()]}
          onOpenSettings={onOpenNotificationSettings}
          onClose={() => {
            setInsetInboxMenu(null);
            insetInboxTrigger.current?.focus();
          }}
        />
      ) : null}
      {sessionMenu ? (
        <ExplorerMenu
          x={sessionMenu.x}
          y={sessionMenu.y}
          items={sessionMenuItems}
          ariaLabel={
            multipleMenuSessions
              ? `${menuSessionIds.length} selected session actions`
              : "Session actions"
          }
          onPick={onSessionMenuPick}
          onClose={closeSessionMenu}
        />
      ) : null}
      {folderMenu ? (
        <ExplorerMenu
          x={folderMenu.x}
          y={folderMenu.y}
          items={folderMenuItems}
          ariaLabel="Folder actions"
          width={260}
          header={
            <FolderColorSwatches
              colorIndex={menuFolder?.colorIndex}
              customColor={menuFolder?.customColor}
              onChange={onFolderColorChange}
              onCustomChange={onFolderCustomColorChange}
            />
          }
          onPick={onFolderMenuPick}
          onClose={() => setFolderMenu(null)}
        />
      ) : null}
      {filterMenu ? (
        <SessionFiltersMenu
          x={filterMenu.x}
          y={filterMenu.y}
          harnesses={sessionHarnesses}
          filters={sessionFilters}
          onChange={onSessionFiltersChange}
          onClose={() => setFilterMenu(null)}
        />
      ) : null}
      {linkingSession ? (
        <LinkSessionWorkItemDialog
          initial={linkingSession.linkedWorkItem}
          sessionTitle={sessionDisplayTitle(
            linkingSession.title,
            linkingSession.harness,
          )}
          onSave={(item) => {
            onSetSessionLinkedWorkItem?.(linkingSession.id, item);
            setLinkingSession(null);
          }}
          onClose={() => setLinkingSession(null)}
        />
      ) : null}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        aria-valuenow={resize.width}
        aria-valuemin={minWidth}
        aria-valuemax={MAX_WIDTH}
        className={`absolute inset-y-0 -right-px z-10 w-1.5 cursor-col-resize touch-none${
          inset
            ? ""
            : resize.dragging
              ? " bg-content/15"
              : " hover:bg-content/10"
        }`}
        onPointerDown={resize.onPointerDown}
        onDoubleClick={resize.onDoubleClick}
      />
    </aside>
  );

  const rails = (
    <>
      {compactRailVisible ? (
        <CompactProjectRail
          cwd={cwd}
          recents={recents}
          busy={projectPathBusy(busyProjectPaths, cwd)}
          tabs={visibleTabs}
          activeTab={tab}
          tabShown={panelOpen}
          changesLabel={changesLabel}
          changeAdditions={changeAdditions}
          changeDeletions={changeDeletions}
          hasChanges={hasChanges}
          hasUnseenFinished={hasUnseenFinished}
          inboxUnseen={inboxUnseen}
          onSelectProject={onSelectProject}
          onOpenProject={onOpenProject}
          onRemoveProject={onRemoveProject}
          onTabChange={onCompactTabPick}
          onSearch={onSearch}
          searchActive={searchActive}
          onOpenInbox={onOpenInbox}
          inboxActive={inboxActive}
          onOpenNotificationSettings={onOpenNotificationSettings}
          onOpenNotes={notesEnabled ? onOpenNotes : undefined}
          notesActive={notesActive}
          onOpenAutomations={onOpenAutomations}
          automationsActive={automationsActive}
          onOpenSettings={onOpenSettings}
          onTogglePanel={onToggleProjectRail}
          onLeaveActive={onGoBack}
          titleBarAbove={titleBarAbove}
          pulseAgents={railPulseAgents}
          pulseAgentViewActive={pulseAgentViewActive}
        />
      ) : null}
      {railMounted.current && onSelectProject && onOpenProject ? (
        <ProjectRail
          visible={railVisible}
          headerless={inset}
          // In Settings the inset sidebar's width carries over.
          sharedWidth={inset ? railSharedWidth : undefined}
          cwd={cwd}
          recents={recents}
          inboxUnseen={inboxUnseen}
          busyPaths={busyProjectPaths}
          liveAgents={liveAgents}
          activeSessionId={activeSessionId}
          onSelectAgent={onSelectAgent}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onGoBack={onGoBack}
          onGoForward={onGoForward}
          onSearch={onSearch}
          searchActive={searchActive}
          onOpenInbox={onOpenInbox}
          inboxActive={inboxActive}
          notesEnabled={notesEnabled}
          onOpenNotes={onOpenNotes}
          notesActive={notesActive}
          onOpenAutomations={onOpenAutomations}
          automationsActive={automationsActive}
          onTogglePanel={onToggleProjectRail}
          onSelectProject={onSelectProject}
          onOpenProject={onOpenProject}
          onRemoveProject={onRemoveProject}
          settingsOpen={settingsOpen}
          settingsSection={settingsSection}
          onOpenSettings={onOpenSettings}
          onOpenNotificationSettings={onOpenNotificationSettings}
          onSelectSettingsSection={onSelectSettingsSection}
          onCloseSettings={onCloseSettings}
          updateNotice={updateNotice}
          onOpenWhatsNew={onOpenWhatsNew}
          onDismissUpdate={onDismissUpdate}
          pulseAgents={railPulseAgents}
        />
      ) : null}
    </>
  );

  return (
    <div
      className={`flex h-full shrink-0 ${
        railVisible || compactRailVisible || sidebarVisible || drawerRendered
          ? ""
          : "hidden"
      }`}
    >
      {rails}
      {sidebarVisible ? sidebarContent : null}
      {paneHost?.host && paneTab
        ? createPortal(
            <RightPanel
              tab={paneHost.tab}
              tabs={rightTabOrder}
              onReorder={onReorderRightTabs}
              changesLabel={changesLabel}
              hasChangeStats={hasChangeStats}
              changeAdditions={changeAdditions}
              changeDeletions={changeDeletions}
              onTabChange={paneHost.onTabChange}
            >
              {filesPane}
              {changesPane}
              {graphPane}
            </RightPanel>,
            paneHost.host,
          )
        : null}
      {drawerRendered ? (
        // Pinned to the right edge, so the sidebar slides in as the width grows.
        <div
          ref={drawerRef}
          data-sidebar-drawer={drawerClosing ? "closing" : "open"}
          inert={drawerClosing || undefined}
          className={`flex shrink-0 justify-end overflow-hidden ${
            drawerClosing ? "pointer-events-none" : ""
          }`}
        >
          {sidebarContent}
        </div>
      ) : null}
      {peekRendered
        ? createPortal(
            <>
              <div
                ref={peekBackdropRef}
                aria-hidden
                className="sidebar-peek-backdrop pointer-events-none fixed inset-0"
                style={{ zIndex: LAYER.peek }}
              />
              <div
                ref={peekRef}
                data-sidebar-peek={peekClosing ? "closing" : "open"}
                inert={peekClosing || undefined}
                className={`sidebar-peek fixed bottom-1.5 left-1.5 top-10 flex overflow-hidden rounded-[10px] border text-content ${
                  peekClosing ? "pointer-events-none" : ""
                }`}
                style={{ zIndex: LAYER.peek }}
              >
                {sidebarContent}
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}

/** The project a `Project: Previous` / `Project: Next` step is heading to. */
let projectStep: { to: string; direction: 1 | -1 } | null = null;

/**
 * Notes which way a project step runs, so a step that wraps past the last
 * project to the first (or back) still slides on in that direction.
 */
export function noteProjectStep(to: string, delta: number) {
  projectStep = { to, direction: delta < 0 ? -1 : 1 };
}

export const Sidebar = memo(SidebarComponent);

/** The session among `ids` that started `id` through the app CLI, if any. */
export function startedSessionCaller(
  id: string,
  ids: ReadonlySet<string>,
): string | undefined {
  if (!id.startsWith("app-")) return undefined;
  const rest = id.slice("app-".length);
  // The longest listed prefix, since IDs and request IDs both use hyphens.
  for (let index = rest.lastIndexOf("-"); index > 0;) {
    const candidate = rest.slice(0, index);
    if (candidate !== id && ids.has(candidate)) return candidate;
    index = rest.lastIndexOf("-", index - 1);
  }
  return undefined;
}

const NO_STARTED_SESSIONS: {
  byParent: ReadonlyMap<string, SessionSummary[]>;
  childIds: ReadonlySet<string>;
} = { byParent: new Map(), childIds: new Set() };

/**
 * Sessions started through the app CLI are named `app-<caller>-<request>`, so
 * each finds its caller among the listed sessions. One a started session
 * started in turn joins the same top-level session. Sessions whose caller is
 * not listed, such as a Mono's, stay where they are.
 */
export function groupStartedSessions<T extends { id: string }>(
  sessions: readonly T[],
): { byParent: ReadonlyMap<string, T[]>; childIds: ReadonlySet<string> } {
  const ids = new Set(sessions.map((session) => session.id));
  const callerOf = (id: string) => startedSessionCaller(id, ids);
  const byParent = new Map<string, T[]>();
  const childIds = new Set<string>();
  for (const session of sessions) {
    let root = callerOf(session.id);
    if (!root) continue;
    const seen = new Set([session.id]);
    for (let up = callerOf(root); up && !seen.has(up); up = callerOf(up)) {
      seen.add(root);
      root = up;
    }
    childIds.add(session.id);
    const list = byParent.get(root);
    if (list) list.push(session);
    else byParent.set(root, [session]);
  }
  return { byParent, childIds };
}
