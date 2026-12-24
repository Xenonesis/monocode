import { createPortal } from "react-dom";
import { ConnectionsSettings } from "../../connections/ui/ConnectionsSettings";
import { MobileSettings } from "../../mobile/ui/MobileSettings";
import { RotateCcw } from "../../../shared/ui/icons";
import { Component, useCallback, useEffect, useRef, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { McpSettings } from "./McpSettings";
import { WebhooksSettings } from "./WebhooksSettings";
import { RulesPage } from "../../rules/ui/RulesPage";
import { AnalyticsPage } from "../../analytics/ui/AnalyticsPage";
import { BudgetSettings } from "../../usage/ui/BudgetSettings";
import { SandboxPage } from "../../sandbox/ui/SandboxPage";
import { WindowControls } from "../../../app/shell/WindowControls";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { IS_MAC } from "../../../platform/tauri/platform";
import type { RecentProject } from "../../projects/model/recents";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import { settingsSectionDescription, settingsSectionLabel } from "../model/settings";
import type { CollapsedProjectRailMode, SettingsSectionId } from "../model/settings";
import { SkillsPage } from "../../skills/ui/SkillsPage";
import { WorktreesPage } from "../../source-control/ui/WorktreesPage";
import { removeWorktree } from "../../source-control/model/worktrees";
import type { RemoveWorktree } from "../../source-control/model/worktrees";
import type { Session } from "../../sessions/model/session";
import { AppearancePage, useAppearanceSettings } from "./pages/AppearancePage";
import { PageHeader, RevealedSetting, settingDomId } from "./SettingsPrimitives";
import { SettingsSearch } from "./SettingsSearch";
import { GeneralPage } from "./pages/GeneralPage";
import { ChatPage } from "./pages/ChatPage";
import { KeybindingsPage } from "./pages/KeybindingsPage";
import { PulseAgentsPage } from "./pages/PulseAgentsPage";
import { ProvidersPage } from "./pages/ProvidersPage";
import { InboxPage } from "./pages/InboxPage";
import { ArchivePage } from "./pages/ArchivePage";

/**
 * The `data-setting-id` Settings should reveal when it opens: one of the ids in
 * `SETTINGS_INDEX`. Inbox integrations pass their provider id.
 */
export type SettingsAnchor = string;

type Props = {
  section: SettingsSectionId;
  /** Card to scroll to; the General page is too long to land at the top. */
  anchor?: SettingsAnchor | null;
  /** Project to focus when opening notification settings from a quick action. */
  notificationProjectPath?: string | null;
  /** Changes for each quick action, including repeated requests for one project. */
  notificationSettingsRequest?: number;
  recents?: RecentProject[];
  cwd: string;
  sessions: SessionSummary[];
  liveSessions?: Session[];
  onRemoveWorktree?: RemoveWorktree;
  onCheckWorktreeRemoval?: RemoveWorktree;
  onDeleteWorktreeSessions?: (
    sessionIds: readonly string[],
  ) => Promise<boolean>;
  besideRail?: boolean;
  /**
   * The inset layout's title bar slot. When given, the breadcrumb and actions
   * render there in place of the tabs and the page drops its own header row;
   * `null` means the slot hasn't mounted yet, so neither shows for a frame.
   */
  headerHost?: HTMLElement | null;
  onClose: () => void;
  /** Lets search jump to a setting that lives on another page. */
  onSelectSection?: (section: SettingsSectionId) => void;
  onOpenSession: (sessionId: string) => void;
  onArchiveSession: (sessionId: string, archived: boolean) => void;
  onDeleteSession: (sessionId: string) => void;
  onRestoreProject?: (path: string) => void;
  onDeleteProject?: (path: string) => void;
  onOpenWhatsNew: (version: string) => void;
  collapsedProjectRailMode?: CollapsedProjectRailMode;
  onCollapsedProjectRailModeChange?: (mode: CollapsedProjectRailMode) => void;
};

class SettingsSectionErrorBoundary extends Component<
  {
    section: SettingsSectionId;
    onReset: () => void;
    children: ReactNode;
  },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Settings section failed to render:", error, info);
  }

  componentDidUpdate(prevProps: { section: SettingsSectionId }) {
    if (prevProps.section !== this.props.section && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-5 text-sm text-content">
        <div className="font-medium text-rose-300">
          This settings section ran into an unexpected error.
        </div>
        <p className="mt-1 text-xs text-content/60">
          {this.state.error.message || "Unknown error"}
        </p>
        <div className="mt-4 flex gap-2">
          <SecondaryButton
            onClick={() => {
              this.setState({ error: null });
            }}
          >
            Retry
          </SecondaryButton>
          {this.props.section !== "general" ? (
            <SecondaryButton
              onClick={() => {
                this.setState({ error: null });
                this.props.onReset();
              }}
            >
              Back to General
            </SecondaryButton>
          ) : null}
        </div>
      </div>
    );
  }
}

export function SettingsView({
  section,
  anchor = null,
  notificationProjectPath = null,
  notificationSettingsRequest = 0,
  recents,
  cwd,
  sessions,
  liveSessions,
  onRemoveWorktree = removeWorktree,
  onCheckWorktreeRemoval,
  onDeleteWorktreeSessions,
  besideRail = false,
  headerHost,
  onClose,
  onSelectSection,
  onOpenSession,
  onArchiveSession,
  onDeleteSession,
  onRestoreProject,
  onDeleteProject,
  onOpenWhatsNew,
  collapsedProjectRailMode,
  onCollapsedProjectRailModeChange,
}: Props) {
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const [revealed, setRevealed] = useState<string | null>(anchor);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const appearance = useAppearanceSettings(
    collapsedProjectRailMode,
    onCollapsedProjectRailModeChange,
  );

  useEffect(() => setRevealed(anchor), [anchor, notificationSettingsRequest]);

  // Section is a dependency so a search result on another page scrolls once
  // that page has mounted the row.
  useEffect(() => {
    if (!revealed) return;
    // A project quick action lets the project card focus itself after discovery.
    if (!(revealed === "project-notifications" && notificationProjectPath)) {
      document
        .getElementById(settingDomId(revealed))
        ?.scrollIntoView?.({ block: "center" });
    }
    const timer = window.setTimeout(() => setRevealed(null), 1800);
    return () => window.clearTimeout(timer);
  }, [revealed, section, notificationProjectPath, notificationSettingsRequest]);

  const onReveal = useCallback(
    (next: SettingsSectionId, settingId: string | null) => {
      if (next !== section) onSelectSection?.(next);
      setRevealed(settingId);
    },
    [onSelectSection, section],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    // Let dialogs and other Settings controls handle Escape first.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The breadcrumb and page actions, in the page's own header row or the
  // inset title bar. There the bar already sits 6px past the rail, and the
  // card ends 6px short of the window, so the padding keeps both ends 10px
  // inside the card's edges.
  const inTitleBar = headerHost !== undefined;
  const settingsHeader = (
    <>
      <div
        className={`flex min-w-0 flex-1 items-center gap-2 text-[13px] ${
          inTitleBar ? "pr-3 pl-1" : "px-3"
        }`}
      >
        <span className="shrink-0 text-content/45">Settings</span>
        <span aria-hidden className="shrink-0 text-content/25">
          /
        </span>
        <span className="min-w-0 truncate text-content">
          {settingsSectionLabel(section)}
        </span>
      </div>
      <div
        className={`flex shrink-0 items-center gap-1.5 ${
          inTitleBar ? "pr-4" : "pr-2"
        }`}
        data-tauri-drag-region="false"
      >
        {section === "appearance" ? (
          <button
            type="button"
            onClick={appearance.restoreDefaults}
            className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-content/50 hover:bg-content/10 hover:text-content"
          >
            <RotateCcw className="size-3.5" strokeWidth={1.75} />
            Restore defaults
          </button>
        ) : null}
        <SettingsSearch onReveal={onReveal} />
      </div>
    </>
  );

  return (
    <div
      role="region"
      aria-label="Settings"
      data-app-settings
      className="flex min-h-0 min-w-0 flex-1 flex-col text-content"
    >
      {headerHost !== undefined ? (
        headerHost &&
        createPortal(
          <div className="flex h-full min-w-0 flex-1 items-center">
            {settingsHeader}
          </div>,
          headerHost,
        )
      ) : (
        <div
          className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
          data-tauri-drag-region="deep"
        >
          {IS_MAC && !besideRail ? <div className="w-[78px] shrink-0" /> : null}
          {settingsHeader}
          {IS_MAC ? null : <WindowControls />}
        </div>
      )}

      {section === "skills" ? (
        <SkillsPage
          key={cwd}
          cwd={cwd}
          header={
            <PageHeader
              title={settingsSectionLabel(section)}
              description={settingsSectionDescription(section)}
            />
          }
        />
      ) : (
        <RevealedSetting.Provider value={revealed}>
          <div
            ref={lockOverscroll}
            className="@container/settings min-h-0 flex-1 overflow-y-auto overscroll-none"
          >
            <div className="mx-auto w-full max-w-5xl px-5 py-6 pb-16 @min-[560px]/settings:px-8 @min-[560px]/settings:py-8">
              <PageHeader
                title={settingsSectionLabel(section)}
                description={settingsSectionDescription(section)}
              />
              <SettingsSectionErrorBoundary
                section={section}
                onReset={() => onSelectSection?.("general")}
              >
              {section === "general" ? (
                <GeneralPage onOpenWhatsNew={onOpenWhatsNew} />
              ) : null}
              {section === "connections" ? (
                <div className="flex flex-col gap-10">
                  <ConnectionsSettings />
                  <MobileSettings />
                </div>
              ) : null}
              {section === "appearance" ? (
                <AppearancePage appearance={appearance} />
              ) : null}
              {section === "chat" ? <ChatPage /> : null}
              {section === "keybindings" ? <KeybindingsPage /> : null}
              {section === "monos" ? <PulseAgentsPage /> : null}
              {section === "mcp" ? (
                <McpSettings cwd={cwd} recents={recents} />
              ) : null}
              {section === "rules" ? <RulesPage cwd={cwd} /> : null}
              {section === "analytics" ? (
                <div className="flex flex-col gap-8">
                  <AnalyticsPage cwd={cwd} recents={recents} />
                  <BudgetSettings liveSessions={liveSessions} />
                </div>
              ) : null}
              {section === "sandbox" ? <SandboxPage /> : null}
              {section === "providers" ? (
                <ProvidersPage cwd={cwd} recents={recents} />
              ) : null}
              {section === "webhooks" ? <WebhooksSettings /> : null}
              {section === "worktrees" ? (
                <WorktreesPage
                  cwd={cwd}
                  recents={recents}
                  liveSessions={liveSessions}
                  onRemove={onRemoveWorktree}
                  onCheckRemove={onCheckWorktreeRemoval}
                  onDeleteSessions={onDeleteWorktreeSessions}
                />
              ) : null}
              {section === "inbox" ? (
                <InboxPage
                  cwd={cwd}
                  recents={recents}
                  notificationProjectPath={notificationProjectPath}
                  notificationSettingsRequest={notificationSettingsRequest}
                />
              ) : null}
              {section === "archive" ? (
                <ArchivePage
                  cwd={cwd}
                  sessions={sessions}
                  onOpenSession={onOpenSession}
                  onArchiveSession={onArchiveSession}
                  onDeleteSession={onDeleteSession}
                  onRestoreProject={onRestoreProject}
                  onDeleteProject={onDeleteProject}
                />
              ) : null}
              </SettingsSectionErrorBoundary>
            </div>
          </div>
        </RevealedSetting.Provider>
      )}
    </div>
  );
}
