import { createRelaySession } from "./relayTransport";
import type { RelayConfig, RelayConnectionState, RelaySession } from "./relayCore";
import { WebRtcPeer } from "./webrtcTransport";

export type ActiveTransport = "none" | "quic" | "webrtc" | "relay";

type TransportSnapshot = {
  transport: ActiveTransport;
  relayState: RelayConnectionState;
  relayPeers: number;
};

const sessions = new Map<string, RelaySession>();
const relayWatches = new Map<number, { session: RelaySession; remoteId: number }>();
let nextRelayWatchHandle = 1_000_000;
let activeWebRtcPeer: WebRtcPeer | null = null;
let activeWebRtcKey: string | null = null;
let webrtcConnecting = false;

let snapshot: TransportSnapshot = {
  transport: "none",
  relayState: "idle",
  relayPeers: 0,
};

const listeners = new Set<(snap: TransportSnapshot) => void>();

function emitSnapshot(partial: Partial<TransportSnapshot>): void {
  snapshot = { ...snapshot, ...partial };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function getTransportSnapshot(): TransportSnapshot {
  return snapshot;
}

export function setActiveTransport(transport: ActiveTransport): void {
  if (snapshot.transport === transport) return;
  emitSnapshot({ transport });
}

export function subscribeTransport(listener: (snap: TransportSnapshot) => void): () => void {
  listeners.add(listener);
  listener(snapshot);
  return () => {
    listeners.delete(listener);
  };
}

function sessionKey(config: RelayConfig, deviceId: string): string {
  return `${config.url}|${config.room}|${deviceId}`;
}

export function getOrCreateRelaySession(config: RelayConfig, deviceId: string): RelaySession {
  const key = sessionKey(config, deviceId);
  const existing = sessions.get(key);
  if (existing) return existing;

  for (const [oldKey, oldSession] of sessions) {
    oldSession.close();
    sessions.delete(oldKey);
  }

  const session = createRelaySession(config, deviceId);
  session.subscribeState((relayState, relayPeers) => {
    emitSnapshot({ relayState, relayPeers });
  });
  sessions.set(key, session);
  return session;
}

export function closeAllRelaySessions(): void {
  suspendWebRtc();
  for (const [id, entry] of relayWatches) {
    void entry.session.closeWatch(entry.remoteId);
    relayWatches.delete(id);
  }
  for (const [key, session] of sessions) {
    session.close();
    sessions.delete(key);
  }
  emitSnapshot({ transport: "none", relayState: "idle", relayPeers: 0 });
}

export function isWebRtcConnected(config: RelayConfig, deviceId: string): boolean {
  return (
    activeWebRtcKey === sessionKey(config, deviceId) &&
    activeWebRtcPeer?.currentState === "connected"
  );
}

/**
 * Starts a non-blocking direct WebRTC DataChannel negotiation over the E2EE
 * relay. Safe to call repeatedly; no-ops when already connected or connecting.
 */
export function ensureWebRtcPeer(config: RelayConfig, deviceId: string): void {
  const key = sessionKey(config, deviceId);
  if (
    activeWebRtcKey === key &&
    (activeWebRtcPeer?.currentState === "connected" || webrtcConnecting)
  ) {
    return;
  }
  suspendWebRtc();
  const relaySession = getOrCreateRelaySession(config, deviceId);
  const peer = new WebRtcPeer({
    relaySession,
    onStateChange: (state) => {
      if (activeWebRtcPeer !== peer) return;
      if (state === "connected") {
        if (snapshot.transport !== "quic") {
          emitSnapshot({ transport: "webrtc" });
        }
      } else if (state === "closed" || state === "failed") {
        if (snapshot.transport === "webrtc") {
          emitSnapshot({ transport: "relay" });
        }
      }
    },
  });
  activeWebRtcPeer = peer;
  activeWebRtcKey = key;
  webrtcConnecting = true;
  void peer
    .connect()
    .catch(() => false)
    .finally(() => {
      if (activeWebRtcPeer === peer) {
        webrtcConnecting = false;
      }
    });
}

export function requestViaWebRtc<T>(
  config: RelayConfig,
  deviceId: string,
  method: string,
  params: object = {},
  id?: string,
): Promise<T> {
  if (!isWebRtcConnected(config, deviceId) || !activeWebRtcPeer) {
    return Promise.reject(new Error("WebRTC DataChannel is not connected"));
  }
  return activeWebRtcPeer.request<T>(method, params, id);
}

export function restartWebRtcIce(): void {
  activeWebRtcPeer?.restartIce();
}

export function suspendWebRtc(): void {
  const peer = activeWebRtcPeer;
  activeWebRtcPeer = null;
  activeWebRtcKey = null;
  webrtcConnecting = false;
  if (peer) {
    peer.close("closed");
  }
  if (snapshot.transport === "webrtc") {
    emitSnapshot({ transport: sessions.size > 0 ? "relay" : "none" });
  }
}

export function isRelayWatchHandle(watchId: number): boolean {
  return relayWatches.has(watchId);
}

export async function openRelayWatch(
  config: RelayConfig,
  deviceId: string,
  method: string,
  params: { conversationId?: string; [key: string]: unknown },
): Promise<number> {
  const session = getOrCreateRelaySession(config, deviceId);
  const remoteId = await session.openWatch(method, params);
  const handle = nextRelayWatchHandle++;
  relayWatches.set(handle, { session, remoteId });
  emitSnapshot({ transport: "relay" });
  return handle;
}

export async function nextRelayUpdates<T>(watchId: number, timeoutMs: number): Promise<T[]> {
  const entry = relayWatches.get(watchId);
  if (!entry) return [];
  return entry.session.nextUpdates<T>(entry.remoteId, timeoutMs);
}

export async function closeRelayWatch(watchId: number): Promise<void> {
  const entry = relayWatches.get(watchId);
  if (!entry) return;
  relayWatches.delete(watchId);
  await entry.session.closeWatch(entry.remoteId);
}
