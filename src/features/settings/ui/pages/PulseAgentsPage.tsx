import { RotateCcw } from "../../../../shared/ui/icons";
import { useMemo, useSyncExternalStore } from "react";
import { IS_MAC } from "../../../../platform/tauri/platform";
import { saveRailPulseAgentsPinned, useRailPulseAgentsPinned } from "../../model/displayPrefs";
import { PixelMascot } from "../../../projects/ui/PixelMascot";
import { defaultPulseAgentName, listPulseAgents, pulseAgentLook, pulseAgentProjectsPhrase, pulseAgentsSnapshot, subscribePulseAgents, updatePulseAgent } from "../../../pulses/model/mono";
import type { PulseAgent } from "../../../pulses/model/mono";
import { resetPulseAgentDefaults } from "../../../pulses/model/monoFiles";
import { ConfirmReset } from "../../../pulses/ui/ConfirmReset";
import { loadPulseAgentsEnabled, loadPulseAgentMenuBarIcon, savePulseAgentMenuBarIcon, subscribePulseAgentMenuBarIcon, savePulseAgentsEnabled, subscribePulseAgentsEnabled } from "../../model/settings";
import { Group, Row, Toggle } from "../SettingsPrimitives";

/** Monos on or off, and each Mono the user has. */
export function PulseAgentsPage() {
  const enabled = useSyncExternalStore(
    subscribePulseAgentsEnabled,
    loadPulseAgentsEnabled,
    () => true,
  );
  const menuBarIcon = useSyncExternalStore(
    subscribePulseAgentMenuBarIcon,
    loadPulseAgentMenuBarIcon,
    () => true,
  );
  const railPinned = useRailPulseAgentsPinned();
  const snapshot = useSyncExternalStore(subscribePulseAgents, pulseAgentsSnapshot);
  const pulseAgents = useMemo(() => listPulseAgents(), [snapshot]);

  return (
    <>
      <Group title="Pulses">
        <Row
          id="monos-enabled"
          label="Show pulses"
          description="Agents of your own on the project rail. Each works on the projects you give it, remembers what matters and picks up habits it runs on its own. Turn this off to hide them."
        >
          <Toggle label="Show pulses" on={enabled} onChange={savePulseAgentsEnabled} />
        </Row>
        <Row
          id="rail-monos-pinned"
          label="Pin pulses to the icon rail"
          description="When the project rail is collapsed to icons, show each Pulse at the top of the rail, above a divider, instead of inside the project picker."
        >
          <Toggle
            label="Pin pulses to the icon rail"
            on={railPinned}
            onChange={saveRailPulseAgentsPinned}
            disabled={!enabled}
          />
        </Row>
        {IS_MAC && (
          <Row
            id="mono-menu-bar-icon"
            label="Menu bar icon"
            description="Chat with a Pulse or open the quick composer from the macOS menu bar. Turn this off to hide the icon."
          >
            <Toggle
              label="Menu bar icon"
              on={menuBarIcon}
              onChange={savePulseAgentMenuBarIcon}
            />
          </Row>
        )}
      </Group>
      <Group
        id="mono-list"
        title="Your pulses"
        description="Choose whether new sessions started by each Pulse appear in the sidebar. Hidden sessions remain saved and can be opened from the Pulse's chat. Add a Pulse with the plus on the rail and choose its projects from its details."
      >
        {pulseAgents.length ? (
          pulseAgents.map((pulseAgent) => <PulseAgentRow key={pulseAgent.id} pulseAgent={pulseAgent} />)
        ) : (
          <p className="px-4 py-3.5 text-[12px] text-content/45">
            No pulses yet.
          </p>
        )}
      </Group>
    </>
  );
}

function PulseAgentRow({ pulseAgent }: { pulseAgent: PulseAgent }) {
  const look = pulseAgentLook(pulseAgent);
  return (
    <Row
      label={
        <span className="flex min-w-0 items-center gap-2">
          <PixelMascot
            name={look.mascot}
            color={look.color}
            still
            className="size-4 shrink-0"
          />
          <span className="truncate">{look.name}</span>
        </span>
      }
      description={
        look.projects.length
          ? `Works on ${pulseAgentProjectsPhrase(look.projects)}`
          : "No projects yet"
      }
    >
      <span className="text-[12px] leading-5 text-content/50">
        Show Pulse spawned session on the sidebar
      </span>
      <Toggle
        label={`Show sessions started by ${look.name} in sidebar`}
        on={pulseAgent.showStartedSessionsInSidebar === true}
        onChange={(on) =>
          updatePulseAgent(pulseAgent.id, (entry) => ({
            ...entry,
            showStartedSessionsInSidebar: on,
          }))
        }
      />
      <ConfirmReset
        label="Reset Pulse"
        title={`Reset ${look.name} to its defaults?`}
        body={`Its soul goes back to the default and its name to ${defaultPulseAgentName(look.mascot)}. Changes to its soul can't be recovered.`}
        kept="Its conversation, projects, memory and habits will be kept."
        failure="Could not reset the Pulse."
        onConfirm={() => resetPulseAgentDefaults(pulseAgent.id)}
      >
        {(open, ref) => (
          <button
            ref={ref}
            type="button"
            title="Reset to defaults"
            aria-label={`Reset ${look.name} to defaults`}
            onClick={open}
            className="grid size-7 place-items-center rounded-md text-content/40 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.96]"
          >
            <RotateCcw className="size-3.5" strokeWidth={1.75} />
          </button>
        )}
      </ConfirmReset>
    </Row>
  );
}
