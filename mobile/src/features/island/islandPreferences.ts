import { Storage } from "@/platform/storage";
import { useSyncExternalStore } from "react";

export type IslandMode = "smart" | "always";

export type IslandPreferences = {
  enabled: boolean;
  mode: IslandMode;
  ongoingNotification: boolean;
  systemOverlay: boolean;
};

const STORAGE_KEY = "island.preferences.v1";

const DEFAULT_PREFERENCES: IslandPreferences = {
  enabled: true,
  mode: "smart",
  ongoingNotification: true,
  systemOverlay: false,
};

function load(): IslandPreferences {
  try {
    const raw = Storage.getItemSync(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<IslandPreferences> | null;
    if (!parsed || typeof parsed !== "object") return DEFAULT_PREFERENCES;
    return {
      enabled:
        typeof parsed.enabled === "boolean"
          ? parsed.enabled
          : DEFAULT_PREFERENCES.enabled,
      mode: parsed.mode === "always" ? "always" : "smart",
      ongoingNotification:
        typeof parsed.ongoingNotification === "boolean"
          ? parsed.ongoingNotification
          : DEFAULT_PREFERENCES.ongoingNotification,
      systemOverlay:
        typeof parsed.systemOverlay === "boolean"
          ? parsed.systemOverlay
          : DEFAULT_PREFERENCES.systemOverlay,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

let cached: IslandPreferences | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function getSnapshot(): IslandPreferences {
  return (cached ??= load());
}

export function updateIslandPreferences(patch: Partial<IslandPreferences>) {
  const next: IslandPreferences = { ...getSnapshot(), ...patch };
  cached = next;
  void Storage.setItem(STORAGE_KEY, JSON.stringify(next));
  listeners.forEach((listener) => listener());
}

export function useIslandPreferences() {
  const prefs = useSyncExternalStore(subscribe, getSnapshot);
  return {
    ...prefs,
    setEnabled: (enabled: boolean) => updateIslandPreferences({ enabled }),
    setMode: (mode: IslandMode) => updateIslandPreferences({ mode }),
    setOngoingNotification: (ongoingNotification: boolean) =>
      updateIslandPreferences({ ongoingNotification }),
    setSystemOverlay: (systemOverlay: boolean) =>
      updateIslandPreferences({ systemOverlay }),
  };
}
