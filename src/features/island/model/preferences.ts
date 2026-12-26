import { IS_MAC } from "../../../platform/tauri/platform";
import { canonicalShortcut } from "../../quick-composer/model/quickComposerShortcut";
import { schedulePreferencesMirror } from "../../settings/model/kvPreferences";
import type { IslandAnimationTier, IslandMode } from "./types";

export const ISLAND_PREF_KEYS = {
  enabled: "pulsecode.island.enabled",
  mode: "pulsecode.island.mode",
  displayTarget: "pulsecode.island.displayTarget",
  smartSuppress: "pulsecode.island.smartSuppress",
  showQuota: "pulsecode.island.showQuota",
  animationTier: "pulsecode.island.animationTier",
  quickPromptEnabled: "pulsecode.island.quickPromptEnabled",
  quickPromptShortcut: "pulsecode.island.quickPromptShortcut",
  quickPromptFocusOnLaunch: "pulsecode.island.quickPromptFocusOnLaunch",
} as const;

export const ISLAND_PREFS_CHANGE_EVENT = "pulsecode:island-prefs-change";

export type IslandPreferences = {
  enabled: boolean;
  mode: IslandMode;
  displayTarget: string;
  smartSuppress: boolean;
  showQuota: boolean;
  animationTier: IslandAnimationTier;
  quickPromptEnabled: boolean;
  quickPromptShortcut: string;
  quickPromptFocusOnLaunch: boolean;
};

export function defaultIslandQuickPromptShortcut(isMac = IS_MAC): string {
  return isMac ? "Command+Shift+Space" : "Control+Shift+Space";
}

export function detectQuickPromptShortcutConflict({
  islandShortcut,
  quickComposerEnabled,
  quickComposerShortcut,
  isMac = IS_MAC,
}: {
  islandShortcut: string;
  quickComposerEnabled: boolean;
  quickComposerShortcut: string;
  isMac?: boolean;
}): string | null {
  if (!isMac || !quickComposerEnabled) return null;
  const a = canonicalShortcut(islandShortcut);
  const b = canonicalShortcut(quickComposerShortcut);
  if (!a || !b || a !== b) return null;
  return "Conflicts with Quick Composer shortcut on macOS. Change one of them or disable the other.";
}

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    schedulePreferencesMirror();
  } catch {
    // private mode / quota
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(ISLAND_PREFS_CHANGE_EVENT));
  }
}

function parseBool(raw: string | null, fallback: boolean): boolean {
  if (raw == null) return fallback;
  return raw === "1" || raw === "true";
}

export function loadIslandEnabled(defaultValue = true): boolean {
  return parseBool(readRaw(ISLAND_PREF_KEYS.enabled), defaultValue);
}

export function saveIslandEnabled(value: boolean): void {
  writeRaw(ISLAND_PREF_KEYS.enabled, value ? "1" : "0");
}

export function loadIslandMode(): IslandMode {
  return readRaw(ISLAND_PREF_KEYS.mode) === "persistent"
    ? "persistent"
    : "quiet";
}

export function saveIslandMode(value: IslandMode): void {
  writeRaw(ISLAND_PREF_KEYS.mode, value);
}

export function loadIslandDisplayTarget(): string {
  const raw = readRaw(ISLAND_PREF_KEYS.displayTarget);
  return raw && raw.trim() ? raw : "primary";
}

export function saveIslandDisplayTarget(value: string): void {
  writeRaw(ISLAND_PREF_KEYS.displayTarget, value.trim() || "primary");
}

export function loadIslandSmartSuppress(): boolean {
  return parseBool(readRaw(ISLAND_PREF_KEYS.smartSuppress), true);
}

export function saveIslandSmartSuppress(value: boolean): void {
  writeRaw(ISLAND_PREF_KEYS.smartSuppress, value ? "1" : "0");
}

export function loadIslandShowQuota(): boolean {
  return parseBool(readRaw(ISLAND_PREF_KEYS.showQuota), true);
}

export function saveIslandShowQuota(value: boolean): void {
  writeRaw(ISLAND_PREF_KEYS.showQuota, value ? "1" : "0");
}

export function loadIslandAnimationTier(): IslandAnimationTier {
  return readRaw(ISLAND_PREF_KEYS.animationTier) === "reduced"
    ? "reduced"
    : "standard";
}

export function saveIslandAnimationTier(value: IslandAnimationTier): void {
  writeRaw(ISLAND_PREF_KEYS.animationTier, value);
}

export function loadIslandQuickPromptEnabled(defaultValue = !IS_MAC): boolean {
  return parseBool(readRaw(ISLAND_PREF_KEYS.quickPromptEnabled), defaultValue);
}

export function saveIslandQuickPromptEnabled(value: boolean): void {
  writeRaw(ISLAND_PREF_KEYS.quickPromptEnabled, value ? "1" : "0");
}

export function loadIslandQuickPromptShortcut(): string {
  const raw = readRaw(ISLAND_PREF_KEYS.quickPromptShortcut);
  const fallback = defaultIslandQuickPromptShortcut();
  if (!raw || !raw.trim()) return fallback;
  return canonicalShortcut(raw.trim()) ?? fallback;
}

export function saveIslandQuickPromptShortcut(value: string): void {
  const normalized = canonicalShortcut(value.trim()) ?? defaultIslandQuickPromptShortcut();
  writeRaw(ISLAND_PREF_KEYS.quickPromptShortcut, normalized);
}

export function loadIslandQuickPromptFocusOnLaunch(): boolean {
  return parseBool(readRaw(ISLAND_PREF_KEYS.quickPromptFocusOnLaunch), false);
}

export function saveIslandQuickPromptFocusOnLaunch(value: boolean): void {
  writeRaw(ISLAND_PREF_KEYS.quickPromptFocusOnLaunch, value ? "1" : "0");
}

export function loadIslandPreferences(defaultEnabled = true): IslandPreferences {
  return {
    enabled: loadIslandEnabled(defaultEnabled),
    mode: loadIslandMode(),
    displayTarget: loadIslandDisplayTarget(),
    smartSuppress: loadIslandSmartSuppress(),
    showQuota: loadIslandShowQuota(),
    animationTier: loadIslandAnimationTier(),
    quickPromptEnabled: loadIslandQuickPromptEnabled(),
    quickPromptShortcut: loadIslandQuickPromptShortcut(),
    quickPromptFocusOnLaunch: loadIslandQuickPromptFocusOnLaunch(),
  };
}
