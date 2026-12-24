import type { Address, Identity } from "./nativeLink";

export type RelayInvitationEndpoint = {
  url: string;
  room: string;
  secret: string;
};

export type Invitation = {
  version: number;
  name: string;
  expires: number;
  fingerprint?: string;
  addresses?: Address[];
  identity?: Identity;
  relay?: RelayInvitationEndpoint;
};

const ALLOWED_SCHEMES = new Set(["pulsecode:", "monocode:"]);
const PAIRING_PATH_RE = /^\/+(pair|relay)(?:\/|[?#]|$)/i;

function invitationKind(url: URL): "pair" | "relay" | null {
  if (!ALLOWED_SCHEMES.has(url.protocol)) return null;
  const host = url.hostname.toLowerCase();
  if (host === "pair" || host === "relay") return host;
  if (host === "") {
    const normalized = url.pathname.replace(/\/+/g, "/").replace(/\/$/, "").toLowerCase();
    if (normalized === "/pair") return "pair";
    if (normalized === "/relay") return "relay";
  }
  return null;
}

export function isPairingUrl(text: string): boolean {
  try {
    return invitationKind(new URL(text.trim())) !== null;
  } catch {
    return false;
  }
}

export function isPairingPath(path: string): boolean {
  const trimmed = path.trim();
  if (!trimmed) return false;
  if (isPairingUrl(trimmed)) return true;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return false;
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return PAIRING_PATH_RE.test(withLeadingSlash);
}

function validateAddresses(addresses: unknown): addresses is Address[] {
  return (
    Array.isArray(addresses) &&
    addresses.length >= 1 &&
    addresses.length <= 16 &&
    addresses.every(
      (address) =>
        address != null &&
        typeof address === "object" &&
        typeof (address as Address).host === "string" &&
        (address as Address).host.length > 0 &&
        (address as Address).host.length <= 253 &&
        Number.isInteger((address as Address).port) &&
        (address as Address).port > 0 &&
        (address as Address).port <= 65535,
    )
  );
}

function validateRelay(raw: unknown): RelayInvitationEndpoint | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const candidate = raw as Partial<RelayInvitationEndpoint>;
  if (
    typeof candidate.url !== "string" ||
    typeof candidate.room !== "string" ||
    typeof candidate.secret !== "string"
  ) {
    return undefined;
  }
  const url = candidate.url.trim();
  const room = candidate.room.trim();
  const secret = candidate.secret.trim();
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "wss:" && parsed.protocol !== "ws:") {
    return undefined;
  }
  if (!room || room.length > 128 || secret.length < 16 || secret.length > 256) {
    return undefined;
  }
  return { url: parsed.toString(), room, secret };
}

export function parseInvitation(text: string): Invitation {
  if (text.length > 12_000) throw new Error("This pairing code is too large");
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    throw new Error(
      "Scan a PulseCode pairing code from desktop Settings → Connections",
    );
  }
  const kind = invitationKind(url);
  if (!kind) {
    throw new Error(
      "Scan a PulseCode pairing code from desktop Settings → Connections",
    );
  }

  if (kind === "relay") {
    const relay = validateRelay({
      url: url.searchParams.get("url") ?? "",
      room: url.searchParams.get("room") ?? "",
      secret: url.searchParams.get("secret") ?? "",
    });
    if (!relay) throw new Error("Invalid relay pairing link");
    const expiresParam = url.searchParams.get("expires");
    const expires =
      expiresParam != null && Number.isFinite(Number(expiresParam))
        ? Number(expiresParam)
        : Date.now() / 1000 + 3600;
    if (expires <= Date.now() / 1000) {
      throw new Error(
        "This code expired. Choose Pair phone on desktop to make a new one.",
      );
    }
    return {
      version: 1,
      name: url.searchParams.get("name")?.trim() || "PulseCode Desktop",
      expires,
      relay,
    };
  }

  const code = url.searchParams.get("i");
  if (!code || !/^[A-Za-z0-9_-]+$/.test(code)) {
    throw new Error("Invalid pairing code");
  }
  const base64 = code.replaceAll("-", "+").replaceAll("_", "/");
  const bytes = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  const invitation = JSON.parse(
    decodeURIComponent(
      Array.from(
        bytes,
        (byte) => `%${byte.charCodeAt(0).toString(16).padStart(2, "0")}`,
      ).join(""),
    ),
  ) as Invitation;

  const relay = invitation.relay ? validateRelay(invitation.relay) : undefined;
  if (invitation.relay && !relay) {
    throw new Error("Invalid relay endpoint in pairing code");
  }

  const hasLan =
    invitation.fingerprint !== undefined ||
    invitation.addresses !== undefined ||
    invitation.identity !== undefined;

  if (
    invitation.version !== 1 ||
    typeof invitation.name !== "string" ||
    typeof invitation.expires !== "number"
  ) {
    throw new Error("Invalid pairing code");
  }

  if (hasLan) {
    if (
      typeof invitation.fingerprint !== "string" ||
      !/^[a-f0-9]{64}$/.test(invitation.fingerprint) ||
      !validateAddresses(invitation.addresses) ||
      typeof invitation.identity?.certificate !== "string" ||
      typeof invitation.identity?.privateKey !== "string"
    ) {
      throw new Error("Invalid pairing code");
    }
  } else if (!relay) {
    throw new Error("Invalid pairing code");
  }

  if (invitation.expires <= Date.now() / 1000) {
    throw new Error(
      "This code expired. Choose Pair phone on desktop to make a new one.",
    );
  }
  return {
    ...invitation,
    ...(relay ? { relay } : {}),
  };
}
