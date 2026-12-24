import { ArrowDownCircle, Loader, RefreshCw } from "../../../../shared/ui/icons";
import { useEffect, useState } from "react";
import { SecondaryButton } from "../../../../shared/ui/SecondaryButton";
import { IS_MAC, IS_WIN } from "../../../../platform/tauri/platform";
import { loadCloseToTray, loadFileTabMode, loadLiveAgentsEnabled, loadNotesEnabled, loadQuickComposerEnabled, loadQuickComposerShortcut, loadTabAnimationsEnabled, saveCloseToTray, saveFileTabMode, saveLiveAgentsEnabled, saveNotesEnabled, saveQuickComposerEnabled, saveTabAnimationsEnabled } from "../../model/settings";
import type { FileTabMode } from "../../model/settings";
import { loadSoundsEnabled, saveSoundsEnabled } from "../../model/sounds";
import { setQuickComposerShortcut } from "../../../quick-composer/model/quickComposer";
import { quickComposerShortcutLabel } from "../../../quick-composer/model/quickComposerShortcut";
import { cachedNotificationPermission, loadNotificationsEnabled, probeNotificationPermission, requestNotificationPermission, saveNotificationsEnabled } from "../../../notifications/model/notifications";
import type { NotificationPermission } from "../../../notifications/model/notifications";
import { loadAutoDownloadUpdates, packageManagedInstall, packageManagerHint, readAppVersion, requestOpenUpdateDialog, runUpdateFlow, saveAutoDownloadUpdates, stagePendingUpdate, useUpdaterSnapshot } from "../../../../app/model/updater";
import { Group, NotificationsBlocked, Row, Segmented, Toggle } from "../SettingsPrimitives";
import { AgentIslandSettingsGroup } from "../../../island/ui/AgentIslandSettingsGroup";

export function GeneralPage({
  onOpenWhatsNew,
}: {
  onOpenWhatsNew: (version: string) => void;
}) {
  const [soundsEnabled, setSoundsEnabled] = useState(loadSoundsEnabled);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    loadNotificationsEnabled,
  );
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermission>(cachedNotificationPermission);
  const [notesEnabled, setNotesEnabled] = useState(loadNotesEnabled);
  const [liveAgentsEnabled, setLiveAgentsEnabled] = useState(
    loadLiveAgentsEnabled,
  );
  const [fileTabMode, setFileTabMode] = useState<FileTabMode>(loadFileTabMode);
  const [tabAnimationsEnabled, setTabAnimationsEnabled] = useState(
    loadTabAnimationsEnabled,
  );
  const [closeToTray, setCloseToTray] = useState(loadCloseToTray);
  const [quickComposerEnabled, setQuickComposerEnabled] = useState(
    loadQuickComposerEnabled,
  );
  const [quickComposerError, setQuickComposerError] = useState<string | null>(
    null,
  );

  // The user may flip the switch in System Settings and come back: re-read
  // the OS state whenever the window regains focus while the toggle is on.
  useEffect(() => {
    if (!notificationsEnabled) return;
    const refresh = () => {
      void probeNotificationPermission().then(setNotificationPermission);
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [notificationsEnabled]);

  const onSoundsEnabled = (next: boolean) => {
    saveSoundsEnabled(next);
    setSoundsEnabled(next);
  };

  const onNotificationsEnabled = (next: boolean) => {
    saveNotificationsEnabled(next);
    setNotificationsEnabled(next);
    if (!next) return;
    void requestNotificationPermission().then(setNotificationPermission);
  };

  const onNotesEnabled = (next: boolean) => {
    saveNotesEnabled(next);
    setNotesEnabled(next);
  };

  const onQuickComposerEnabled = (next: boolean) => {
    saveQuickComposerEnabled(next);
    setQuickComposerEnabled(next);
    setQuickComposerError(null);
    void setQuickComposerShortcut(next).catch((error: unknown) => {
      // Another app already owns the combination. Leave the switch where the
      // user put it so the next launch tries again, but say why it is dead.
      setQuickComposerError(String(error));
    });
  };

  const onLiveAgentsEnabled = (next: boolean) => {
    saveLiveAgentsEnabled(next);
    setLiveAgentsEnabled(next);
  };

  const onFileTabMode = (next: FileTabMode) => {
    saveFileTabMode(next);
    setFileTabMode(next);
  };

  const onTabAnimationsEnabled = (next: boolean) => {
    saveTabAnimationsEnabled(next);
    setTabAnimationsEnabled(next);
  };

  const onCloseToTray = (next: boolean) => {
    saveCloseToTray(next);
    setCloseToTray(next);
  };

  return (
    <>
      <Group
        title="Alerts"
        description="How PulseCode reaches you while you are looking somewhere else."
      >
        <Row
          id="sounds"
          label="Sounds"
          description="Short cues for project activity, finished turns, and available updates. Choose project notification categories in Inbox settings. Switches and Copy on a finished turn also play."
        >
          <Toggle
            label="Sounds"
            on={soundsEnabled}
            onChange={onSoundsEnabled}
          />
        </Row>
        <Row
          id="notifications"
          label="Notifications"
          description="Notify when a reminder is due, or when an agent finishes or needs input in another session or while PulseCode is in the background. Click the notification to open that session."
        >
          {notificationsEnabled && notificationPermission === "denied" ? (
            <NotificationsBlocked />
          ) : null}
          {notificationsEnabled && notificationPermission === "unsupported" ? (
            <span className="text-[12px] text-content/45">
              Not available on this platform
            </span>
          ) : null}
          <Toggle
            label="Notifications"
            on={notificationsEnabled}
            onChange={onNotificationsEnabled}
          />
        </Row>
      </Group>

      <Group
        title="Workspace"
        description="How project navigation and workspace tabs behave."
      >
        <Row
          id="file-tabs"
          label="File tabs"
          description="Open files beside the active chat, or give each file a normal tab in the top bar. Top-bar files can still be combined into split panes."
        >
          <Segmented
            label="File tabs"
            value={fileTabMode}
            options={[
              { value: "pane", label: "Beside chat" },
              { value: "workspace", label: "Top bar" },
            ]}
            onChange={onFileTabMode}
          />
        </Row>
        <Row
          id="tab-animations"
          label="Tab animations"
          description="Animate tabs as they open and close. Turn this off for instant tab changes."
        >
          <Toggle
            label="Tab animations"
            on={tabAnimationsEnabled}
            onChange={onTabAnimationsEnabled}
          />
        </Row>
        <Row
          id="notes"
          label="Notes"
          description="A global markdown notebook on the project rail. Save a finished turn from the transcript, then mention it later with @note or add it to chat."
        >
          <Toggle label="Notes" on={notesEnabled} onChange={onNotesEnabled} />
        </Row>
        {IS_MAC && (
          <Row
            id="quick-composer"
            label="Quick composer"
            description={`Press ${quickComposerShortcutLabel(loadQuickComposerShortcut())} in any app to float a prompt over it and start a session without switching to PulseCode. Change the shortcut in Keybindings. Return starts it in the background; ⌘Return starts it and brings the session forward.`}
          >
            {quickComposerError ? (
              <span className="text-[12px] text-content/45">
                {quickComposerError}
              </span>
            ) : null}
            <Toggle
              label="Quick composer"
              on={quickComposerEnabled}
              onChange={onQuickComposerEnabled}
            />
          </Row>
        )}
        <Row
          id="working-agents"
          label="Working agents"
          description="When two or more chats are in flight, a card on the project rail lists them so you can jump across projects. Finished turns stay until you open that session."
        >
          <Toggle
            label="Working agents"
            on={liveAgentsEnabled}
            onChange={onLiveAgentsEnabled}
          />
        </Row>
        {IS_WIN && (
          <Row
            id="close-to-tray"
            label="Close to tray"
            description="Closing a window hides it to the system tray instead of quitting, so running agents keep going. Reopen from the tray icon, and quit for real from its menu. Turn this off to have close end the window."
          >
            <Toggle
              label="Close to tray"
              on={closeToTray}
              onChange={onCloseToTray}
            />
          </Row>
        )}
      </Group>

      <AgentIslandSettingsGroup />

      <Group title="About">
        <UpdateRow onOpenWhatsNew={onOpenWhatsNew} />
        <AutoDownloadUpdatesRow />
      </Group>
    </>
  );
}

function AutoDownloadUpdatesRow() {
  const snapshot = useUpdaterSnapshot();
  const [autoDownload, setAutoDownload] = useState(loadAutoDownloadUpdates);

  const onToggle = (next: boolean) => {
    setAutoDownload(next);
    saveAutoDownloadUpdates(next);
    if (next && snapshot.phase === "available") {
      void stagePendingUpdate({ silentErrors: true });
    }
  };

  return (
    <Row
      id="auto-download-updates"
      label="Auto-download updates"
      description="Download and verify new PulseCode updates quietly in the background without interrupting active sessions."
    >
      <Toggle
        label="Auto-download updates"
        on={autoDownload}
        onChange={onToggle}
      />
    </Row>
  );
}

function UpdateRow({
  onOpenWhatsNew,
}: {
  onOpenWhatsNew: (version: string) => void;
}) {
  const snapshot = useUpdaterSnapshot();
  const [fallbackVersion, setFallbackVersion] = useState("…");
  const [packageManaged, setPackageManaged] = useState<
    ReturnType<typeof packageManagedInstall> extends Promise<infer T> ? T : never
  >(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([readAppVersion(), packageManagedInstall()]).then(
      ([version, managed]) => {
        if (cancelled) return;
        setFallbackVersion(version);
        setPackageManaged(managed);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const currentVersion =
    snapshot.currentVersion !== "…" ? snapshot.currentVersion : fallbackVersion;
  const managed = snapshot.packageManaged ?? packageManaged;
  const busy =
    snapshot.phase === "checking" || snapshot.phase === "downloading";
  const hasUpdate = snapshot.phase === "available";
  const isReady = snapshot.phase === "ready";

  const onClick = async () => {
    if (busy) {
      if (snapshot.phase === "downloading") requestOpenUpdateDialog();
      return;
    }
    if (isReady) {
      requestOpenUpdateDialog();
      return;
    }
    if (hasUpdate) {
      requestOpenUpdateDialog();
      void stagePendingUpdate({ silentErrors: false });
      return;
    }
    await runUpdateFlow(true);
  };

  const status = isReady
    ? `Version ${snapshot.availableVersion} is downloaded and ready to install.`
    : snapshot.phase === "available"
      ? `Version ${snapshot.availableVersion} is available.`
      : snapshot.phase === "downloading"
        ? `Downloading${snapshot.progress != null ? ` ${snapshot.progress}%` : "…"}`
        : snapshot.phase === "checking"
          ? "Checking for updates…"
          : snapshot.phase === "current"
            ? "You're on the latest version."
            : snapshot.phase === "error"
              ? (snapshot.error ?? "Update check failed.")
              : managed
                ? packageManagerHint(managed)
                : loadAutoDownloadUpdates()
                  ? "PulseCode checks for and downloads updates automatically."
                  : "PulseCode checks for updates; download them when you're ready.";

  return (
    <Row
      id="update"
      label={
        <span className="flex items-baseline gap-2">
          Version
          <span className="font-mono text-[12px] text-content/45">
            {currentVersion}
          </span>
        </span>
      }
      description={status}
    >
      <div className="flex items-center gap-2">
        <SecondaryButton
          onClick={() => onOpenWhatsNew(currentVersion)}
          disabled={currentVersion === "…"}
        >
          What's new
        </SecondaryButton>
        <SecondaryButton
          onClick={() => void onClick()}
          disabled={snapshot.phase === "checking"}
        >
          {busy ? (
            <Loader className="size-3.5 animate-spin" aria-hidden />
          ) : isReady || hasUpdate ? (
            <ArrowDownCircle className="size-3.5 text-accent" aria-hidden />
          ) : (
            <RefreshCw className="size-3.5" strokeWidth={1.75} aria-hidden />
          )}
          {isReady
            ? "Restart & update"
            : snapshot.phase === "downloading"
              ? "View progress"
              : hasUpdate
                ? "Download"
                : "Check for updates"}
        </SecondaryButton>
      </div>
    </Row>
  );
}
