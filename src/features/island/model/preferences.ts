import { schedulePreferencesMirror } from "../../settings/model/kvPreferences";
import type { IslandAnimationTier, IslandMode } from "./types";

export const ISLAND_PREF_KEYS = {
  enabled: "pulsecode.island.enabled",
  mode: "pulsecode.island.mode",
  displayTarget: "pulsecode.island.displayTarget",
  smartSuppress: "pulsecode.island.smartSuppress",
  showQuota: "pulsecode.island.showQuota",
  animationTier: "pulsecode.island.animationTier",
} as const;

export const ISLAND_PREFS_CHANGE_EVENT = "pulsecode:island-prefs-change";

export type IslandPreferences = {
  enabled: boolean;
  mode: IslandMode;
  displayTarget: string;
  smartSuppress: boolean;
  showQuota: boolean;
  animationTier: IslandAnimationTier;
};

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
  return readRaw(ISLAND_PREF_KEYS.mode) === "quiet" ? "quiet" : "persistent";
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

export function loadIslandPreferences(defaultEnabled = true): IslandPreferences {
  return {
    enabled: loadIslandEnabled(defaultEnabled),
    mode: loadIslandMode(),
    displayTarget: loadIslandDisplayTarget(),
    smartSuppress: loadIslandSmartSuppress(),
    showQuota: loadIslandShowQuota(),
    animationTier: loadIslandAnimationTier(),
  };
}
