/**
 * Pure, dependency-free WebRTC P2P signaling, fingerprint verification, and
 * DataChannel framing/fragmentation helpers.
 *
 * Kept free of React Native and DOM imports so the root Vitest suite can test
 * every boundary and security check directly.
 */

/** Max DataChannel SCTP message payload size for cross-platform interop (16 KiB). */
export const WEBRTC_DC_MAX_MESSAGE_BYTES = 16 * 1024;
/** Logical reassembled request ceiling (matches QUIC REQUEST_LIMIT = 32 MiB). */
export const WEBRTC_LOGICAL_MAX_MESSAGE_BYTES = 32 * 1024 * 1024;
/** Fixed binary frame header: [magic:1][flags:1][streamId:4][index:2][total:2] = 10 bytes. */
export const WEBRTC_FRAME_HEADER_BYTES = 10;
/** Max UTF-8/binary payload bytes carried inside a single fragmented DataChannel message. */
export const WEBRTC_FRAME_PAYLOAD_BYTES = WEBRTC_DC_MAX_MESSAGE_BYTES - WEBRTC_FRAME_HEADER_BYTES;

/** Magic byte identifying PulseCode fragmented DataChannel frames. */
const FRAME_MAGIC = 0x50; // 'P'
const FRAME_FLAG_UTF8 = 0x01;

/** Default non-blocking P2P connect timeout before staying on E2EE relay. */
export const DEFAULT_P2P_CONNECT_TIMEOUT_MS = 8_000;
/** Stale incomplete fragment reassembly TTL. */
export const WEBRTC_REASSEMBLY_TTL_MS = 30_000;
/** Max concurrent incomplete multi-frame messages allowed in memory. */
export const WEBRTC_MAX_PENDING_STREAMS = 16;

/** Backpressure thresholds for DataChannel `bufferedAmount`. */
export const WEBRTC_DC_BUFFERED_LOW_THRESHOLD = 256 * 1024;
export const WEBRTC_DC_BUFFERED_HIGH_WATERMARK = 1024 * 1024;

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** Public STUN defaults; TURN is optional and must come from user settings. */
export const DEFAULT_ICE_SERVERS: readonly IceServerConfig[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

export interface P2pOfferParams {
  sessionId: string;
  sdp: string;
  /** SHA-256 DTLS certificate fingerprint bound inside the E2EE relay message. */
  fingerprint: string;
  iceServers?: IceServerConfig[];
}

export interface P2pOfferResult {
  sessionId: string;
  accepted: boolean;
  sdp?: string;
  fingerprint?: string;
  reason?: string;
}

export interface P2pAnswerParams {
  sessionId: string;
  sdp: string;
  fingerprint: string;
}

export interface P2pIceParams {
  sessionId: string;
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
}

const SHA256_FINGERPRINT_LINE_RE = /^a=fingerprint:sha-256\s+([0-9a-fA-F:]+)\s*$/im;
const HEX_64_RE = /^[0-9a-f]{64}$/;

/**
 * Normalize a SHA-256 DTLS fingerprint (`AA:BB:...` or raw hex) into lowercase
 * colon-less 64-character hex. Returns `null` if invalid.
 */
export function normalizeFingerprint(input: string): string | null {
  const cleaned = input.trim().replace(/^sha-256\s+/i, "").replace(/:/g, "").toLowerCase();
  return HEX_64_RE.test(cleaned) ? cleaned : null;
}

/**
 * Extract the `a=fingerprint:sha-256 ...` line from an SDP offer or answer.
 */
export function extractDtlsFingerprintFromSdp(sdp: string): string | null {
  const match = SHA256_FINGERPRINT_LINE_RE.exec(sdp);
  if (!match?.[1]) return null;
  return normalizeFingerprint(match[1]);
}

/**
 * Constant-time comparison of two SHA-256 DTLS certificate fingerprints.
 */
export function verifyDtlsFingerprint(expected: string, actual: string): boolean {
  const normExpected = normalizeFingerprint(expected);
  const normActual = normalizeFingerprint(actual);
  if (!normExpected || !normActual || normExpected.length !== normActual.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < normExpected.length; i += 1) {
    diff |= normExpected.charCodeAt(i) ^ normActual.charCodeAt(i);
  }
  return diff === 0;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * Fragment a UTF-8 JSON message into fixed-header binary frames that never
 * exceed `maxMessageBytes` (defaults to 16 KiB for cross-platform SCTP interop).
 */
export function fragmentMessage(
  streamId: number,
  message: string,
  maxMessageBytes: number = WEBRTC_DC_MAX_MESSAGE_BYTES,
): Uint8Array[] {
  if (!Number.isInteger(streamId) || streamId < 0 || streamId > 0xffffffff) {
    throw new Error(`Invalid P2P streamId: ${streamId}`);
  }
  const maxPayload = Math.max(1, maxMessageBytes - WEBRTC_FRAME_HEADER_BYTES);
  const bytes = textEncoder.encode(message);
  if (bytes.byteLength > WEBRTC_LOGICAL_MAX_MESSAGE_BYTES) {
    throw new Error(
      `P2P message exceeds logical limit (${bytes.byteLength} > ${WEBRTC_LOGICAL_MAX_MESSAGE_BYTES})`,
    );
  }
  const total = Math.max(1, Math.ceil(bytes.byteLength / maxPayload));
  if (total > 0xffff) {
    throw new Error(`P2P message requires too many fragments (${total} > 65535)`);
  }

  const frames: Uint8Array[] = [];
  for (let index = 0; index < total; index += 1) {
    const start = index * maxPayload;
    const end = Math.min(bytes.byteLength, start + maxPayload);
    const slice = bytes.subarray(start, end);
    const frame = new Uint8Array(WEBRTC_FRAME_HEADER_BYTES + slice.byteLength);
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    view.setUint8(0, FRAME_MAGIC);
    view.setUint8(1, FRAME_FLAG_UTF8);
    view.setUint32(2, streamId >>> 0, false);
    view.setUint16(6, index, false);
    view.setUint16(8, total, false);
    frame.set(slice, WEBRTC_FRAME_HEADER_BYTES);
    frames.push(frame);
  }
  return frames;
}

interface PendingStream {
  total: number;
  received: number;
  totalBytes: number;
  chunks: (Uint8Array | undefined)[];
  updatedAt: number;
}

/**
 * Reassembles fragmented binary DataChannel frames into complete UTF-8 strings.
 * Rejects malformed headers, oversized messages, and stale incomplete streams.
 */
export class P2pFrameReassembler {
  private readonly pending = new Map<number, PendingStream>();
  private readonly maxLogicalBytes: number;
  private readonly ttlMs: number;
  private readonly maxPendingStreams: number;

  constructor(options: {
    maxLogicalBytes?: number;
    ttlMs?: number;
    maxPendingStreams?: number;
  } = {}) {
    this.maxLogicalBytes = options.maxLogicalBytes ?? WEBRTC_LOGICAL_MAX_MESSAGE_BYTES;
    this.ttlMs = options.ttlMs ?? WEBRTC_REASSEMBLY_TTL_MS;
    this.maxPendingStreams = options.maxPendingStreams ?? WEBRTC_MAX_PENDING_STREAMS;
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  clear(): void {
    this.pending.clear();
  }

  pruneExpired(now: number = Date.now()): void {
    for (const [id, entry] of this.pending) {
      if (now - entry.updatedAt > this.ttlMs) {
        this.pending.delete(id);
      }
    }
  }

  push(frame: Uint8Array, now: number = Date.now()): string | null {
    this.pruneExpired(now);

    if (frame.byteLength < WEBRTC_FRAME_HEADER_BYTES) {
      throw new Error("Malformed P2P frame: shorter than header");
    }
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    const magic = view.getUint8(0);
    const flags = view.getUint8(1);
    const streamId = view.getUint32(2, false);
    const index = view.getUint16(6, false);
    const total = view.getUint16(8, false);

    if (magic !== FRAME_MAGIC) {
      throw new Error(`Malformed P2P frame: unexpected magic 0x${magic.toString(16)}`);
    }
    if ((flags & FRAME_FLAG_UTF8) === 0) {
      throw new Error(`Unsupported P2P frame flags: 0x${flags.toString(16)}`);
    }
    if (total === 0 || index >= total) {
      throw new Error(`Malformed P2P frame: invalid index ${index}/${total}`);
    }

    const payload = frame.subarray(WEBRTC_FRAME_HEADER_BYTES);
    // Fast path for single-frame messages.
    if (total === 1) {
      if (payload.byteLength > this.maxLogicalBytes) {
        throw new Error(`P2P message exceeds logical limit (${payload.byteLength})`);
      }
      return textDecoder.decode(payload);
    }

    let entry = this.pending.get(streamId);
    if (!entry) {
      if (this.pending.size >= this.maxPendingStreams) {
        throw new Error("Too many concurrent incomplete P2P messages");
      }
      entry = {
        total,
        received: 0,
        totalBytes: 0,
        chunks: new Array<Uint8Array | undefined>(total),
        updatedAt: now,
      };
      this.pending.set(streamId, entry);
    } else if (entry.total !== total) {
      this.pending.delete(streamId);
      throw new Error(`P2P stream ${streamId} fragment count mismatch (${total} != ${entry.total})`);
    }

    entry.updatedAt = now;
    // Duplicate fragments are ignored idempotently.
    if (entry.chunks[index] === undefined) {
      const nextTotalBytes = entry.totalBytes + payload.byteLength;
      if (nextTotalBytes > this.maxLogicalBytes) {
        this.pending.delete(streamId);
        throw new Error(`P2P stream ${streamId} exceeds logical limit (${nextTotalBytes})`);
      }
      entry.chunks[index] = payload.slice();
      entry.totalBytes = nextTotalBytes;
      entry.received += 1;
    }

    if (entry.received < entry.total) {
      return null;
    }

    this.pending.delete(streamId);
    const merged = new Uint8Array(entry.totalBytes);
    let offset = 0;
    for (const chunk of entry.chunks) {
      if (!chunk) {
        throw new Error(`P2P stream ${streamId} missing chunk at reassembly`);
      }
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return textDecoder.decode(merged);
  }
}
