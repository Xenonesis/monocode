import {
  DEFAULT_ICE_SERVERS,
  DEFAULT_P2P_CONNECT_TIMEOUT_MS,
  extractDtlsFingerprintFromSdp,
  fragmentMessage,
  P2pFrameReassembler,
  verifyDtlsFingerprint,
  WEBRTC_DC_BUFFERED_HIGH_WATERMARK,
  WEBRTC_DC_BUFFERED_LOW_THRESHOLD,
  WEBRTC_DC_MAX_MESSAGE_BYTES,
  type IceServerConfig,
  type P2pOfferResult,
} from "./p2pProtocol";
import type { RelaySession } from "./relayCore";

export type P2pConnectionState = "idle" | "connecting" | "connected" | "failed" | "closed";

export interface WebRtcPeerOptions {
  relaySession: RelaySession;
  iceServers?: IceServerConfig[];
  connectTimeoutMs?: number;
  onMessage?: (json: string) => void;
  onStateChange?: (state: P2pConnectionState) => void;
}

interface DataChannelLike {
  readyState: string;
  bufferedAmount: number;
  bufferedAmountLowThreshold: number;
  binaryType?: string;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: ArrayBuffer | Uint8Array | string }) => void) | null;
  onbufferedamountlow: (() => void) | null;
  send(data: Uint8Array | ArrayBuffer): void;
  close(): void;
}

interface PeerConnectionLike {
  localDescription: { sdp: string; type: string } | null;
  connectionState?: string;
  onicecandidate: ((ev: { candidate: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null } | null }) => void) | null;
  onconnectionstatechange: (() => void) | null;
  createDataChannel(label: string, options: { ordered: boolean }): DataChannelLike;
  createOffer(): Promise<{ sdp: string; type: string }>;
  setLocalDescription(desc: { sdp: string; type: string }): Promise<void>;
  setRemoteDescription(desc: { sdp: string; type: string }): Promise<void>;
  restartIce?(): void;
  close(): void;
}

function loadRtcPeerConnectionCtor(): (new (config: { iceServers: IceServerConfig[] }) => PeerConnectionLike) | null {
  try {
    // Dynamic require so web/unit-test environments without native modules load cleanly.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("react-native-webrtc") as {
      RTCPeerConnection?: new (config: { iceServers: IceServerConfig[] }) => PeerConnectionLike;
    };
    if (mod.RTCPeerConnection) return mod.RTCPeerConnection;
  } catch {
    // Fallback to global browser RTCPeerConnection (Web Companion).
  }
  const globalRtc = (globalThis as { RTCPeerConnection?: new (config: { iceServers: IceServerConfig[] }) => PeerConnectionLike }).RTCPeerConnection;
  return globalRtc ?? null;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const DEFAULT_RPC_TIMEOUT_MS = 25_000;

/**
 * Manages a single direct WebRTC DataChannel peer connection signaled over the
 * authenticated E2EE relay session.
 */
export class WebRtcPeer {
  private pc: PeerConnectionLike | null = null;
  private dc: DataChannelLike | null = null;
  private readonly reassembler = new P2pFrameReassembler();
  private readonly pending = new Map<string, PendingRpc>();
  private readonly sessionId: string;
  private readonly options: WebRtcPeerOptions;
  private nextStreamId = 1;
  private state: P2pConnectionState = "idle";
  private connectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: WebRtcPeerOptions) {
    this.options = options;
    this.sessionId = `p2p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  get currentState(): P2pConnectionState {
    return this.state;
  }

  private setState(next: P2pConnectionState): void {
    if (this.state === next) return;
    this.state = next;
    this.options.onStateChange?.(next);
  }

  private clearTimer(): void {
    if (this.connectTimer !== null) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  /**
   * Non-blocking direct P2P connect attempt. Resolves `true` if the DataChannel
   * opens before `connectTimeoutMs` (default 8s); otherwise cleanly closes and
   * resolves `false` so traffic stays on the E2EE relay.
   */
  async connect(): Promise<boolean> {
    if (this.state === "connected") return true;
    const Ctor = loadRtcPeerConnectionCtor();
    if (!Ctor) {
      this.setState("failed");
      return false;
    }

    this.setState("connecting");
    const iceServers = this.options.iceServers?.length
      ? [...this.options.iceServers]
      : [...DEFAULT_ICE_SERVERS];
    const timeoutMs = this.options.connectTimeoutMs ?? DEFAULT_P2P_CONNECT_TIMEOUT_MS;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        this.clearTimer();
        if (!ok) {
          this.close("failed");
        }
        resolve(ok);
      };

      this.connectTimer = setTimeout(() => finish(false), timeoutMs);

      try {
        const pc = new Ctor({ iceServers });
        this.pc = pc;

        const dc = pc.createDataChannel("pulsecode-rpc", { ordered: true });
        dc.binaryType = "arraybuffer";
        dc.bufferedAmountLowThreshold = WEBRTC_DC_BUFFERED_LOW_THRESHOLD;
        this.dc = dc;

        dc.onopen = () => {
          this.setState("connected");
          finish(true);
        };
        dc.onclose = () => {
          if (this.state === "connected") {
            this.close("closed");
          } else {
            finish(false);
          }
        };
        dc.onerror = () => finish(false);
        dc.onmessage = (event) => {
          try {
            const raw = event.data;
            const bytes =
              raw instanceof Uint8Array
                ? raw
                : raw instanceof ArrayBuffer
                  ? new Uint8Array(raw)
                  : null;
            if (!bytes) return;
            const message = this.reassembler.push(bytes);
            if (message !== null) {
              this.handleIncomingMessage(message);
              this.options.onMessage?.(message);
            }
          } catch {
            // Never log payload bytes; drop malformed frames safely.
          }
        };

        pc.onicecandidate = (event) => {
          const cand = event.candidate;
          if (!cand?.candidate) return;
          void this.options.relaySession
            .request("p2p.ice", {
              sessionId: this.sessionId,
              candidate: cand.candidate,
              sdpMid: cand.sdpMid ?? null,
              sdpMLineIndex: cand.sdpMLineIndex ?? null,
            })
            .catch(() => {
              // Best-effort trickle ICE.
            });
        };

        pc.onconnectionstatechange = () => {
          const s = pc.connectionState;
          if (s === "failed" || s === "closed") {
            finish(false);
          }
        };

        void (async () => {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          const localSdp = pc.localDescription?.sdp ?? offer.sdp;
          const localFp = extractDtlsFingerprintFromSdp(localSdp);
          if (!localFp) {
            finish(false);
            return;
          }

          const answer = await this.options.relaySession.request<P2pOfferResult>("p2p.offer", {
            sessionId: this.sessionId,
            sdp: localSdp,
            fingerprint: localFp,
            iceServers,
          });
          if (!answer.accepted || !answer.sdp || !answer.fingerprint) {
            finish(false);
            return;
          }
          const answerSdpFp = extractDtlsFingerprintFromSdp(answer.sdp);
          if (!answerSdpFp || !verifyDtlsFingerprint(answer.fingerprint, answerSdpFp)) {
            // Anti-MITM: reject immediately if the answer SDP fingerprint does not
            // match the authenticated E2EE relay binding.
            finish(false);
            return;
          }
          await pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
        })().catch(() => finish(false));
      } catch {
        finish(false);
      }
    });
  }

  /**
   * Send a UTF-8 JSON message across the DataChannel using 16 KiB framing and
   * `bufferedAmount` backpressure.
   */
  async send(message: string): Promise<void> {
    const dc = this.dc;
    if (!dc || this.state !== "connected" || dc.readyState !== "open") {
      throw new Error("WebRTC DataChannel is not open");
    }
    const streamId = this.nextStreamId++;
    const frames = fragmentMessage(streamId, message, WEBRTC_DC_MAX_MESSAGE_BYTES);
    for (const frame of frames) {
      if (dc.bufferedAmount > WEBRTC_DC_BUFFERED_HIGH_WATERMARK) {
        await new Promise<void>((resolve) => {
          const prev = dc.onbufferedamountlow;
          dc.onbufferedamountlow = () => {
            dc.onbufferedamountlow = prev;
            resolve();
          };
          setTimeout(resolve, 100);
        });
      }
      dc.send(frame);
    }
  }

  private handleIncomingMessage(text: string): void {
    let parsed: { id?: unknown; ok?: unknown; result?: unknown; error?: unknown };
    try {
      parsed = JSON.parse(text) as {
        id?: unknown;
        ok?: unknown;
        result?: unknown;
        error?: unknown;
      };
    } catch {
      return;
    }
    const id = typeof parsed.id === "string" ? parsed.id : null;
    if (!id) return;
    const entry = this.pending.get(id);
    if (!entry) return;
    this.pending.delete(id);
    clearTimeout(entry.timer);
    if (parsed.ok === true) {
      entry.resolve(parsed.result);
    } else {
      entry.reject(
        new Error(typeof parsed.error === "string" ? parsed.error : "P2P request failed"),
      );
    }
  }

  private rejectAllPending(reason: string): void {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      this.pending.delete(id);
    }
  }

  /**
   * Send a JSON-RPC request over the open DataChannel and await the response.
   */
  async request<T>(
    method: string,
    params: object = {},
    id = `p2p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    timeoutMs = DEFAULT_RPC_TIMEOUT_MS,
  ): Promise<T> {
    if (this.state !== "connected" || !this.dc || this.dc.readyState !== "open") {
      throw new Error("WebRTC DataChannel is not open");
    }
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("WebRTC DataChannel request timed out"));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
      const payload = JSON.stringify({ id, method, params });
      void this.send(payload).catch((err) => {
        if (this.pending.delete(id)) {
          clearTimeout(timer);
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    });
  }

  /** Request an ICE restart after a network interface transition. */
  restartIce(): void {
    this.pc?.restartIce?.();
  }

  close(finalState: P2pConnectionState = "closed"): void {
    this.clearTimer();
    this.reassembler.clear();
    this.rejectAllPending("WebRTC DataChannel closed");
    try {
      this.dc?.close();
    } catch {
      // Ignore close errors.
    }
    try {
      this.pc?.close();
    } catch {
      // Ignore close errors.
    }
    this.dc = null;
    this.pc = null;
    this.setState(finalState);
  }
}
