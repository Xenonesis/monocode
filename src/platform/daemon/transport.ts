import { DaemonRpcClient } from "./client";
import { CompanionRelayClient } from "./relayClient";

export interface DaemonRpcTransport {
  call<T = unknown>(method: string, params?: unknown): Promise<T>;
  onNotification<T = unknown>(
    method: string,
    handler: (params: T) => void,
  ): () => void;
  close(): void;
}

let activeClient: DaemonRpcTransport | null = null;

export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}

export function setActiveDaemonClient(client: DaemonRpcTransport | null): void {
  activeClient = client;
}

export function getActiveDaemonClient(): DaemonRpcTransport | null {
  if (activeClient) return activeClient;
  return bootstrapDaemonTransportFromLocation();
}

export function isDaemonTransportActive(): boolean {
  return getActiveDaemonClient() !== null;
}

export function configureDirectDaemonTransport(
  wsUrl: string,
  token: string,
  createWebSocket?: (url: string) => WebSocket,
): DaemonRpcClient {
  const client = new DaemonRpcClient(wsUrl, token, createWebSocket);
  activeClient = client;
  return client;
}

export function configureRelayDaemonTransport(
  pairingUri: string,
  deviceId?: string,
  createWebSocket?: (url: string) => WebSocket,
): CompanionRelayClient {
  const client = CompanionRelayClient.fromPairingUri(
    pairingUri,
    deviceId,
    createWebSocket,
  );
  activeClient = client;
  return client;
}

export function bootstrapDaemonTransportFromLocation(): DaemonRpcTransport | null {
  if (typeof window === "undefined" || !window.location?.search) {
    return null;
  }
  const params = new URLSearchParams(window.location.search);
  const relayUri = params.get("relay");
  if (relayUri) {
    return configureRelayDaemonTransport(relayUri);
  }
  const wsUrl = params.get("daemon");
  const token = params.get("token");
  if (wsUrl && token) {
    return configureDirectDaemonTransport(wsUrl, token);
  }
  return null;
}

export function requireDaemonClient(): DaemonRpcTransport {
  const client = getActiveDaemonClient();
  if (!client) {
    throw new Error(
      "Daemon transport is not configured. Connect to monocode-daemon or an E2EE relay first.",
    );
  }
  return client;
}
