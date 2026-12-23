import { describe, expect, it } from "vitest";
import {
  extractDtlsFingerprintFromSdp,
  fragmentMessage,
  normalizeFingerprint,
  P2pFrameReassembler,
  verifyDtlsFingerprint,
  WEBRTC_DC_MAX_MESSAGE_BYTES,
} from "../../../../mobile/src/features/connection/p2pProtocol";

describe("p2pProtocol", () => {
  it("normalizes, extracts, and verifies SHA-256 DTLS fingerprints", () => {
    const colonFp =
      "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99";
    const sdp = [
      "v=0",
      "o=- 1 2 IN IP4 127.0.0.1",
      `a=fingerprint:sha-256 ${colonFp}`,
      "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    ].join("\r\n");

    const extracted = extractDtlsFingerprintFromSdp(sdp);
    expect(extracted).toBe(normalizeFingerprint(colonFp));
    expect(extracted).not.toBeNull();
    expect(verifyDtlsFingerprint(colonFp, extracted!)).toBe(true);
    expect(
      verifyDtlsFingerprint(colonFp, colonFp.replace(/^AA/, "AB")),
    ).toBe(false);
    expect(extractDtlsFingerprintFromSdp("v=0\r\na=setup:actpass\r\n")).toBeNull();
  });

  it("fragments and reassembles single-frame and multi-frame UTF-8 messages", () => {
    const reassembler = new P2pFrameReassembler();

    const small = JSON.stringify({ jsonrpc: "2.0", id: "1", method: "ping" });
    const smallFrames = fragmentMessage(1, small);
    expect(smallFrames).toHaveLength(1);
    expect(smallFrames[0].byteLength).toBeLessThanOrEqual(WEBRTC_DC_MAX_MESSAGE_BYTES);
    expect(reassembler.push(smallFrames[0])).toBe(small);
    expect(reassembler.pendingCount).toBe(0);

    const large = JSON.stringify({ data: "x".repeat(50_000) });
    const largeFrames = fragmentMessage(42, large);
    expect(largeFrames.length).toBeGreaterThan(3);
    for (const frame of largeFrames) {
      expect(frame.byteLength).toBeLessThanOrEqual(WEBRTC_DC_MAX_MESSAGE_BYTES);
    }

    // Reassemble out of order with a duplicate frame.
    const reordered = [...largeFrames].reverse();
    let result: string | null = null;
    for (const frame of reordered) {
      const out = reassembler.push(frame);
      if (out !== null) result = out;
    }
    expect(result).toBe(large);
    expect(reassembler.pendingCount).toBe(0);

    // Duplicate on a fresh stream is idempotent.
    expect(reassembler.push(largeFrames[0])).toBeNull();
    expect(reassembler.push(largeFrames[0])).toBeNull();
    reassembler.clear();
    expect(reassembler.pendingCount).toBe(0);
  });

  it("rejects malformed frames and expires stale pending streams", () => {
    const reassembler = new P2pFrameReassembler({ ttlMs: 1_000 });
    expect(() => reassembler.push(new Uint8Array([1, 2, 3]))).toThrow(/shorter than header/i);

    const frames = fragmentMessage(7, "y".repeat(25_000));
    expect(reassembler.push(frames[0], 100)).toBeNull();
    expect(reassembler.pendingCount).toBe(1);
    reassembler.pruneExpired(2_000);
    expect(reassembler.pendingCount).toBe(0);
  });
});
