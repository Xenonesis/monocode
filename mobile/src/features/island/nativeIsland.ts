import {
  NativeEventEmitter,
  NativeModules,
  Platform,
} from "react-native";

export type NativeIslandPayload = {
  status: string;
  headline: string;
  subline: string;
  runningCount: number;
  approvalCount: number;
  showNotification: boolean;
  showOverlay: boolean;
  projectId?: string;
  sessionId?: string;
  monoId?: string;
  conversationId?: string;
  requestId?: number;
  taskId?: string;
  command?: string;
  expiresAt?: number;
};

export type NativeIslandActionEvent = {
  action: "ALLOW" | "DENY" | "OPEN" | "DISMISS";
  projectId?: string;
  sessionId?: string;
  monoId?: string;
  conversationId?: string;
  requestId?: number;
  taskId?: string;
  command?: string;
  expiresAt?: number;
};

type PulseIslandNativeModule = {
  hasOverlayPermission(): Promise<boolean>;
  requestOverlayPermission(): Promise<void>;
  syncState(payloadJson: string): void;
  stopService(): void;
  addListener?(eventName: string): void;
  removeListeners?(count: number): void;
};

const nativeModule: PulseIslandNativeModule | undefined =
  Platform.OS === "android"
    ? (NativeModules.PulseIsland as PulseIslandNativeModule | undefined)
    : undefined;

const emitter = nativeModule
  ? new NativeEventEmitter(NativeModules.PulseIsland)
  : null;

export function isNativeIslandAvailable(): boolean {
  return Platform.OS === "android" && Boolean(nativeModule);
}

export async function hasOverlayPermission(): Promise<boolean> {
  if (!nativeModule) return false;
  try {
    return await nativeModule.hasOverlayPermission();
  } catch {
    return false;
  }
}

export async function requestOverlayPermission(): Promise<void> {
  if (!nativeModule) return;
  try {
    await nativeModule.requestOverlayPermission();
  } catch {
    // Ignore if activity unavailable
  }
}

export function syncNativeIsland(payload: NativeIslandPayload): void {
  if (!nativeModule) return;
  try {
    nativeModule.syncState(JSON.stringify(payload));
  } catch {
    // Ignore bridge serialization/runtime errors
  }
}

export function stopNativeIsland(): void {
  if (!nativeModule) return;
  try {
    nativeModule.stopService();
  } catch {
    // Ignore
  }
}

export function addNativeIslandActionListener(
  listener: (event: NativeIslandActionEvent) => void,
): () => void {
  if (!emitter) return () => {};
  const sub = emitter.addListener("pulseIslandAction", (event) => {
    listener(event as NativeIslandActionEvent);
  });
  return () => sub.remove();
}
