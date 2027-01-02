import { gcm } from "@noble/ciphers/aes.js";
import { p256 } from "@noble/curves/nist.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  RELAY_ENVELOPE_VERSION,
  RELAY_HKDF_INFO,
  RelaySession,
  type RelayConfig,
  type RelayCryptoBackend,
  type RelayEnvelope,
} from "./relayCore";

export type { RelayConfig, RelayConnectionState, RelayEnvelope } from "./relayCore";
export { RelayReplayGuard, RelaySession } from "./relayCore";

type EcdhHandle =
  | { kind: "subtle"; pair: CryptoKeyPair }
  | { kind: "noble"; secretKey: Uint8Array };

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ecdhHandles = new Map<string, EcdhHandle>();
let nextHandleId = 1;

function decodeBase64(b64: string): Uint8Array<ArrayBuffer> {
  const clean = b64.trim();
  const bin = atob(clean);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function encodeBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function getSubtleCrypto(): SubtleCrypto | null {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  return null;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(length));
  if (typeof globalThis !== "undefined" && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  throw new Error("Secure random generator (crypto.getRandomValues) is unavailable.");
}

async function hkdfDeriveAesKeyBase64(secretBytes: Uint8Array<ArrayBuffer>, roomId: string): Promise<string> {
  if (secretBytes.byteLength < 16) {
    throw new Error("Pairing secret must be at least 16 bytes");
  }
  const salt = encoder.encode(roomId);
  const info = encoder.encode(RELAY_HKDF_INFO);
  const subtle = getSubtleCrypto();
  if (subtle) {
    const keyMaterial = await subtle.importKey("raw", secretBytes, "HKDF", false, [
      "deriveBits",
    ]);
    const bits = await subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt,
        info,
      },
      keyMaterial,
      256,
    );
    return encodeBase64(new Uint8Array(bits));
  }
  const derived = hkdf(sha256, secretBytes, salt, info, 32);
  return encodeBase64(derived);
}

async function importAesKey(subtle: SubtleCrypto, keyBase64: string): Promise<CryptoKey> {
  const raw = decodeBase64(keyBase64);
  if (raw.byteLength !== 32) {
    throw new Error("Session key must be 32 bytes");
  }
  return subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

function storeEcdhHandle(entry: EcdhHandle): string {
  const handleId = `web-ecdh-${nextHandleId++}`;
  if (ecdhHandles.size >= 64) {
    const oldest = ecdhHandles.keys().next().value;
    if (oldest !== undefined) ecdhHandles.delete(oldest);
  }
  ecdhHandles.set(handleId, entry);
  // Reclaim abandoned handles if the ECDH handshake never completes.
  const expiry = setTimeout(() => {
    ecdhHandles.delete(handleId);
  }, 60_000);
  if (typeof (expiry as { unref?: () => void }).unref === "function") {
    (expiry as { unref: () => void }).unref();
  }
  return handleId;
}

export const webCryptoBackend: RelayCryptoBackend = {
  async deriveKey(pairingSecretBase64: string, roomId: string): Promise<string> {
    const secret = decodeBase64(pairingSecretBase64);
    return hkdfDeriveAesKeyBase64(secret, roomId);
  },

  async encrypt(
    keyBase64: string,
    roomId: string,
    senderId: string,
    seq: number,
    plaintext: string,
  ): Promise<RelayEnvelope> {
    const iv = randomBytes(12);
    const aad = encoder.encode(`${RELAY_ENVELOPE_VERSION}:${roomId}:${senderId}:${seq}`);
    const data = encoder.encode(plaintext);
    const subtle = getSubtleCrypto();
    let sealed: Uint8Array;
    if (subtle) {
      const aesKey = await importAesKey(subtle, keyBase64);
      sealed = new Uint8Array(
        await subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, aesKey, data),
      );
    } else {
      const rawKey = decodeBase64(keyBase64);
      if (rawKey.byteLength !== 32) {
        throw new Error("Session key must be 32 bytes");
      }
      sealed = gcm(rawKey, iv, aad).encrypt(data);
    }
    return {
      v: RELAY_ENVELOPE_VERSION,
      roomId,
      senderId,
      seq,
      nonceBase64: encodeBase64(iv),
      ciphertextBase64: encodeBase64(sealed),
    };
  },

  async decrypt(keyBase64: string, envelope: RelayEnvelope): Promise<string> {
    if (envelope.v !== RELAY_ENVELOPE_VERSION) {
      throw new Error(`Unsupported envelope version: ${envelope.v}`);
    }
    const iv = decodeBase64(envelope.nonceBase64);
    const ciphertext = decodeBase64(envelope.ciphertextBase64);
    const aad = encoder.encode(
      `${envelope.v}:${envelope.roomId}:${envelope.senderId}:${envelope.seq}`,
    );
    const subtle = getSubtleCrypto();
    let plain: Uint8Array;
    if (subtle) {
      const aesKey = await importAesKey(subtle, keyBase64);
      plain = new Uint8Array(
        await subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, aesKey, ciphertext),
      );
    } else {
      const rawKey = decodeBase64(keyBase64);
      if (rawKey.byteLength !== 32) {
        throw new Error("Session key must be 32 bytes");
      }
      plain = gcm(rawKey, iv, aad).decrypt(ciphertext);
    }
    return decoder.decode(plain);
  },

  async createEcdhKeypair(): Promise<{ handleId: string; publicKeyBase64: string }> {
    const subtle = getSubtleCrypto();
    if (subtle) {
      const pair = await subtle.generateKey(
        { name: "ECDH", namedCurve: "P-256" },
        true,
        ["deriveBits"],
      );
      const rawPub = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
      return {
        handleId: storeEcdhHandle({ kind: "subtle", pair }),
        publicKeyBase64: encodeBase64(rawPub),
      };
    }
    const secretKey = p256.utils.randomSecretKey();
    const rawPub = p256.getPublicKey(secretKey, false);
    return {
      handleId: storeEcdhHandle({ kind: "noble", secretKey }),
      publicKeyBase64: encodeBase64(rawPub),
    };
  },

  async agreeEcdh(
    handleId: number | string,
    peerPublicKeyBase64: string,
    roomId: string,
  ): Promise<string> {
    const key = String(handleId);
    const entry = ecdhHandles.get(key);
    ecdhHandles.delete(key);
    if (!entry) {
      throw new Error("Unknown ECDH handle");
    }
    const peerRaw = decodeBase64(peerPublicKeyBase64);
    if (entry.kind === "subtle") {
      const subtle = getSubtleCrypto();
      if (!subtle) {
        throw new Error("Web Crypto became unavailable during ECDH agreement");
      }
      const peerPub = await subtle.importKey(
        "raw",
        peerRaw,
        { name: "ECDH", namedCurve: "P-256" },
        false,
        [],
      );
      const sharedBits = await subtle.deriveBits(
        { name: "ECDH", public: peerPub },
        entry.pair.privateKey,
        256,
      );
      return hkdfDeriveAesKeyBase64(new Uint8Array(sharedBits), roomId);
    }
    // Uncompressed P-256 shared point is 65 bytes (0x04 || X || Y);
    // WebCrypto deriveBits returns the 32-byte X coordinate.
    const sharedPoint = p256.getSharedSecret(entry.secretKey, peerRaw, false);
    const xCoord = new Uint8Array(new ArrayBuffer(32));
    xCoord.set(sharedPoint.slice(1, 33));
    return hkdfDeriveAesKeyBase64(xCoord, roomId);
  },
};

export function createRelaySession(config: RelayConfig, deviceId: string): RelaySession {
  return new RelaySession(config, deviceId, webCryptoBackend);
}
