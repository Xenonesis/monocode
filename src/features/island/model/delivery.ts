import type { IslandDeliveryState } from "./types";

let islandActiveAndUnsilenced = false;

export function setIslandDeliveryActive(active: boolean): void {
  islandActiveAndUnsilenced = active;
}

export function applyIslandDeliveryState(state: IslandDeliveryState): void {
  islandActiveAndUnsilenced = Boolean(state.activeAndUnsilenced);
}

/**
 * When the Agent Dynamic Island is enabled, healthy, and not silenced by Esc,
 * it handles approvals, questions, and completions directly so native OS toasts
 * should not duplicate them.
 */
export function isIslandHandlingNotifications(): boolean {
  return islandActiveAndUnsilenced;
}

export function resetIslandDeliveryStateForTest(): void {
  islandActiveAndUnsilenced = false;
}
