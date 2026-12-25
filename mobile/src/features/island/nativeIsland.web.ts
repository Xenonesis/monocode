import type {
  NativeIslandActionEvent,
  NativeIslandPayload,
} from "./nativeIsland";

export function isNativeIslandAvailable(): boolean {
  return false;
}

export async function hasOverlayPermission(): Promise<boolean> {
  return false;
}

export async function requestOverlayPermission(): Promise<void> {}

export function syncNativeIsland(_payload: NativeIslandPayload): void {}

export function stopNativeIsland(): void {}

export function addNativeIslandActionListener(
  _listener: (event: NativeIslandActionEvent) => void,
): () => void {
  return () => {};
}
