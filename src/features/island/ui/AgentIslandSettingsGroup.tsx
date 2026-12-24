import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Group, Row, Segmented, Toggle } from "../../settings/ui/SettingsPrimitives";
import {
  loadIslandAnimationTier,
  loadIslandDisplayTarget,
  loadIslandEnabled,
  loadIslandMode,
  loadIslandShowQuota,
  loadIslandSmartSuppress,
  saveIslandAnimationTier,
  saveIslandDisplayTarget,
  saveIslandEnabled,
  saveIslandMode,
  saveIslandShowQuota,
  saveIslandSmartSuppress,
} from "../model/preferences";
import type {
  IslandAnimationTier,
  IslandDeliveryState,
  IslandDisplayInfo,
  IslandMode,
} from "../model/types";

export function AgentIslandSettingsGroup() {
  const [enabled, setEnabled] = useState(() => loadIslandEnabled(true));
  const [mode, setMode] = useState<IslandMode>(loadIslandMode);
  const [displayTarget, setDisplayTarget] = useState(loadIslandDisplayTarget);
  const [smartSuppress, setSmartSuppress] = useState(loadIslandSmartSuppress);
  const [showQuota, setShowQuota] = useState(loadIslandShowQuota);
  const [animationTier, setAnimationTier] = useState<IslandAnimationTier>(
    loadIslandAnimationTier,
  );
  const [displays, setDisplays] = useState<IslandDisplayInfo[]>([]);
  const [isWayland, setIsWayland] = useState(false);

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

  return (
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
        description="Persistent keeps a compact micro pill visible while idle. Quiet hides until an agent needs you or briefly peeks on completion."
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
    </Group>
  );
}
