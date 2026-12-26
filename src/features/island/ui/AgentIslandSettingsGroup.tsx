import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  isGlobalShortcut,
  quickComposerShortcutLabel,
  quickComposerShortcutPreview,
  shortcutFromKeyEvent,
} from "../../quick-composer/model/quickComposerShortcut";
import {
  loadQuickComposerEnabled,
  loadQuickComposerShortcut,
} from "../../settings/model/settings";
import { Group, Row, Segmented, Toggle } from "../../settings/ui/SettingsPrimitives";
import {
  defaultIslandQuickPromptShortcut,
  detectQuickPromptShortcutConflict,
  loadIslandAnimationTier,
  loadIslandDisplayTarget,
  loadIslandEnabled,
  loadIslandMode,
  loadIslandQuickPromptEnabled,
  loadIslandQuickPromptFocusOnLaunch,
  loadIslandQuickPromptShortcut,
  loadIslandShowQuota,
  loadIslandSmartSuppress,
  saveIslandAnimationTier,
  saveIslandDisplayTarget,
  saveIslandEnabled,
  saveIslandMode,
  saveIslandQuickPromptEnabled,
  saveIslandQuickPromptFocusOnLaunch,
  saveIslandQuickPromptShortcut,
  saveIslandShowQuota,
  saveIslandSmartSuppress,
} from "../model/preferences";
import type {
  IslandAnimationTier,
  IslandDeliveryState,
  IslandDisplayInfo,
  IslandMode,
} from "../model/types";
import { ExternalCliHooksGroup } from "./ExternalCliHooksGroup";

type ShortcutModifier = "metaKey" | "ctrlKey" | "altKey" | "shiftKey";

function shortcutModifier(event: KeyboardEvent): ShortcutModifier | null {
  if (event.key === "Meta" || event.code.startsWith("Meta")) return "metaKey";
  if (event.key === "Control" || event.code.startsWith("Control")) {
    return "ctrlKey";
  }
  if (event.key === "Alt" || event.code.startsWith("Alt")) return "altKey";
  if (event.key === "Shift" || event.code.startsWith("Shift")) {
    return "shiftKey";
  }
  return null;
}

export function AgentIslandSettingsGroup() {
  const [enabled, setEnabled] = useState(() => loadIslandEnabled(true));
  const [mode, setMode] = useState<IslandMode>(loadIslandMode);
  const [displayTarget, setDisplayTarget] = useState(loadIslandDisplayTarget);
  const [smartSuppress, setSmartSuppress] = useState(loadIslandSmartSuppress);
  const [showQuota, setShowQuota] = useState(loadIslandShowQuota);
  const [animationTier, setAnimationTier] = useState<IslandAnimationTier>(
    loadIslandAnimationTier,
  );
  const [quickPromptEnabled, setQuickPromptEnabled] = useState(
    loadIslandQuickPromptEnabled,
  );
  const [quickPromptShortcut, setQuickPromptShortcut] = useState(
    loadIslandQuickPromptShortcut,
  );
  const [quickPromptFocusOnLaunch, setQuickPromptFocusOnLaunch] = useState(
    loadIslandQuickPromptFocusOnLaunch,
  );
  const [recordingShortcut, setRecordingShortcut] = useState(false);
  const [shortcutPreview, setShortcutPreview] = useState("");
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const heldModifiersRef = useRef<Record<ShortcutModifier, boolean>>({
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
  });
  const [displays, setDisplays] = useState<IslandDisplayInfo[]>([]);
  const [isWayland, setIsWayland] = useState(false);

  const shortcutConflict = quickPromptEnabled
    ? detectQuickPromptShortcutConflict({
        islandShortcut: quickPromptShortcut,
        quickComposerEnabled: loadQuickComposerEnabled(),
        quickComposerShortcut: loadQuickComposerShortcut(),
      })
    : null;

  useEffect(() => {
    let cancelled = false;
    void invoke<IslandDisplayInfo[] | undefined>("agent_island_list_displays")
      .then((list) => {
        if (!cancelled && Array.isArray(list)) setDisplays(list);
      })
      .catch(() => undefined);
    void invoke<IslandDeliveryState | undefined>(
      "agent_island_get_delivery_state",
    )
      .then((state) => {
        if (!cancelled && state) setIsWayland(Boolean(state.isWayland));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const onEnabled = (next: boolean) => {
    setEnabled(next);
    saveIslandEnabled(next);
  };

  const onMode = (next: IslandMode) => {
    setMode(next);
    saveIslandMode(next);
  };

  const onDisplayTarget = (next: string) => {
    setDisplayTarget(next);
    saveIslandDisplayTarget(next);
  };

  const onSmartSuppress = (next: boolean) => {
    setSmartSuppress(next);
    saveIslandSmartSuppress(next);
  };

  const onShowQuota = (next: boolean) => {
    setShowQuota(next);
    saveIslandShowQuota(next);
  };

  const onAnimationTier = (next: IslandAnimationTier) => {
    setAnimationTier(next);
    saveIslandAnimationTier(next);
  };

  const applyQuickPromptShortcut = useCallback(
    async (enabledValue: boolean, chord: string) => {
      setShortcutError(null);
      const conflict = enabledValue
        ? detectQuickPromptShortcutConflict({
            islandShortcut: chord,
            quickComposerEnabled: loadQuickComposerEnabled(),
            quickComposerShortcut: loadQuickComposerShortcut(),
          })
        : null;
      if (conflict) {
        setShortcutError(conflict);
        return;
      }
      try {
        await invoke("agent_island_set_quick_prompt_shortcut", {
          enabled: enabledValue,
          shortcut: chord,
        });
        setQuickPromptEnabled(enabledValue);
        setQuickPromptShortcut(chord);
        saveIslandQuickPromptEnabled(enabledValue);
        saveIslandQuickPromptShortcut(chord);
      } catch (err) {
        setShortcutError(err instanceof Error ? err.message : String(err));
      }
    },
    [],
  );

  useEffect(() => {
    if (!recordingShortcut) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const bare =
        !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
      if (bare && event.code === "Tab") {
        setRecordingShortcut(false);
        setShortcutPreview("");
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === "Escape" || event.code === "Escape") {
        setRecordingShortcut(false);
        setShortcutPreview("");
        setShortcutError(null);
        return;
      }
      const modifier = shortcutModifier(event);
      if (modifier) {
        heldModifiersRef.current[modifier] = true;
      }
      const modifiers = {
        metaKey: event.metaKey || heldModifiersRef.current.metaKey,
        ctrlKey: event.ctrlKey || heldModifiersRef.current.ctrlKey,
        altKey: event.altKey || heldModifiersRef.current.altKey,
        shiftKey: event.shiftKey || heldModifiersRef.current.shiftKey,
      };
      setShortcutPreview(
        quickComposerShortcutPreview(
          modifiers,
          modifier ? undefined : event.code,
          event.key,
        ),
      );
      if (modifier) {
        setShortcutError(null);
        return;
      }
      const next = shortcutFromKeyEvent({ ...modifiers, code: event.code });
      if (!next || !isGlobalShortcut(next)) {
        setShortcutError("Use Command or Control with another key.");
        return;
      }
      setRecordingShortcut(false);
      setShortcutPreview("");
      void applyQuickPromptShortcut(quickPromptEnabled, next);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const modifier = shortcutModifier(event);
      if (!modifier) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      heldModifiersRef.current[modifier] = false;
      const modifiers = {
        metaKey: event.metaKey || heldModifiersRef.current.metaKey,
        ctrlKey: event.ctrlKey || heldModifiersRef.current.ctrlKey,
        altKey: event.altKey || heldModifiersRef.current.altKey,
        shiftKey: event.shiftKey || heldModifiersRef.current.shiftKey,
      };
      modifiers[modifier] = false;
      setShortcutPreview(quickComposerShortcutPreview(modifiers));
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [applyQuickPromptShortcut, quickPromptEnabled, recordingShortcut]);

  const onQuickPromptEnabled = (next: boolean) => {
    void applyQuickPromptShortcut(next, quickPromptShortcut);
  };

  const onQuickPromptFocusOnLaunch = (next: boolean) => {
    setQuickPromptFocusOnLaunch(next);
    saveIslandQuickPromptFocusOnLaunch(next);
  };

  return (
    <>
    <Group title="Agent Island">
      <Row
        id="agent-island"
        label="Agent Dynamic Island"
        description={
          isWayland
            ? "Top-center floating pill for live agent status, approvals, and questions. On Linux Wayland, global cursor placement may be limited by your compositor."
            : "Top-center floating pill for live agent status, tool approvals, clarifying questions, and CI alerts across all open workspaces."
        }
      >
        <Toggle
          label="Agent Dynamic Island"
          on={enabled}
          onChange={onEnabled}
        />
      </Row>
      <Row
        id="agent-island-mode"
        label="Visibility mode"
        description="Quiet shows the spinning logo while PulseCode is working, pops up when your input is needed, and auto-hides shortly after going idle. Persistent keeps a micro pill visible while idle."
      >
        <Segmented<IslandMode>
          label="Agent Island visibility mode"
          value={mode}
          onChange={onMode}
          options={[
            { value: "persistent", label: "Persistent" },
            { value: "quiet", label: "Quiet" },
          ]}
        />
      </Row>
      <Row
        id="agent-island-display"
        label="Display"
        description="Choose which monitor hosts the Agent Island pill."
      >
        <select
          aria-label="Agent Island display"
          value={displayTarget}
          onChange={(e) => onDisplayTarget(e.target.value)}
          className="rounded-lg border border-stroke bg-surface px-2.5 py-1.5 text-[12px] text-content outline-none focus:border-accent"
        >
          <option value="primary">Primary display</option>
          <option value="auto">Follow cursor (Auto)</option>
          {displays.map((display) => (
            <option key={display.id} value={display.id}>
              {display.name}
              {display.isPrimary ? " (Primary)" : ""}
            </option>
          ))}
        </select>
      </Row>
      <Row
        id="agent-island-smart-suppress"
        label="Smart suppression"
        description="Skip auto-expanding blocking cards when the matching PulseCode conversation is already focused on screen."
      >
        <Toggle
          label="Smart suppression"
          on={smartSuppress}
          onChange={onSmartSuppress}
        />
      </Row>
      <Row
        id="agent-island-quota"
        label="Show quota in pill"
        description="Show your highest active provider rate-limit usage percentage inside the compact Island pill."
      >
        <Toggle
          label="Show quota in pill"
          on={showQuota}
          onChange={onShowQuota}
        />
      </Row>
      <Row
        id="agent-island-animation"
        label="Animation tier"
        description="Reduced disables morphing transitions for lower GPU usage or motion sensitivity."
      >
        <Segmented<IslandAnimationTier>
          label="Agent Island animation tier"
          value={animationTier}
          onChange={onAnimationTier}
          options={[
            { value: "standard", label: "Standard" },
            { value: "reduced", label: "Reduced" },
          ]}
        />
      </Row>
      <Row
        id="agent-island-quick-prompt"
        label="Global Quick Prompt shortcut"
        description={
          shortcutError ??
          shortcutConflict ??
          `Press ${quickComposerShortcutLabel(quickPromptShortcut)} anywhere to expand the Island Quick Prompt bar and start or draft a session.`
        }
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              heldModifiersRef.current = {
                metaKey: false,
                ctrlKey: false,
                altKey: false,
                shiftKey: false,
              };
              setShortcutPreview("");
              setShortcutError(null);
              setRecordingShortcut((prev) => !prev);
            }}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium outline-none transition-colors ${
              recordingShortcut
                ? "border-accent bg-accent/15 text-content"
                : "border-stroke bg-surface text-content hover:border-content/30"
            }`}
          >
            {recordingShortcut
              ? shortcutPreview || "Press shortcut…"
              : quickComposerShortcutLabel(quickPromptShortcut)}
          </button>
          <button
            type="button"
            onClick={() => {
              setRecordingShortcut(false);
              setShortcutPreview("");
              void applyQuickPromptShortcut(
                quickPromptEnabled,
                defaultIslandQuickPromptShortcut(),
              );
            }}
            className="text-[11px] text-content/55 hover:text-content"
          >
            Reset
          </button>
          <Toggle
            label="Global Quick Prompt shortcut"
            on={quickPromptEnabled}
            onChange={onQuickPromptEnabled}
          />
        </div>
      </Row>
      <Row
        id="agent-island-quick-prompt-focus"
        label="Focus workspace on Quick Prompt launch"
        description="When off, Quick Prompt launches new sessions quietly in the background without pulling PulseCode over your active app."
      >
        <Toggle
          label="Focus workspace on Quick Prompt launch"
          on={quickPromptFocusOnLaunch}
          onChange={onQuickPromptFocusOnLaunch}
        />
      </Row>
    </Group>
    <ExternalCliHooksGroup />
    </>
  );
}
