import { describe, expect, it } from "vitest";
import {
  isPairingPath,
  isPairingUrl,
} from "../../../../mobile/src/features/connection/invitation";

describe("mobile pairing deep-link matching", () => {
  it("recognizes pairing and relay URLs across slash variants and schemes", () => {
    expect(isPairingUrl("pulsecode://pair?i=abc")).toBe(true);
    expect(isPairingUrl("pulsecode:///pair?i=abc")).toBe(true);
    expect(isPairingUrl("pulsecode://pair/?i=abc")).toBe(true);
    expect(isPairingUrl("pulsecode:///pair/?i=abc")).toBe(true);
    expect(isPairingUrl("PulseCode:////pair?i=abc")).toBe(true);
    expect(isPairingUrl("monocode://pair?i=abc")).toBe(true);
    expect(isPairingUrl("pulsecode://relay?url=wss%3A%2F%2Frelay.example&room=r&secret=s")).toBe(true);
    expect(isPairingUrl("pulsecode:///relay?url=wss%3A%2F%2Frelay.example&room=r&secret=s")).toBe(true);
    expect(isPairingUrl("https://example.com/pair?i=abc")).toBe(false);
    expect(isPairingUrl("pulsecode://settings")).toBe(false);
    expect(isPairingUrl("not a url")).toBe(false);
  });

  it("matches full URLs and scheme-stripped pairing paths for native-intent", () => {
    expect(isPairingPath("pulsecode://pair?i=abc")).toBe(true);
    expect(isPairingPath("pulsecode:///pair?i=abc")).toBe(true);
    expect(isPairingPath("pulsecode://relay?room=abc")).toBe(true);
    expect(isPairingPath("pair?i=abc")).toBe(true);
    expect(isPairingPath("/pair?i=abc")).toBe(true);
    expect(isPairingPath("///pair?i=abc")).toBe(true);
    expect(isPairingPath("/pair/?i=abc")).toBe(true);
    expect(isPairingPath("relay?room=abc")).toBe(true);
    expect(isPairingPath("/relay?room=abc")).toBe(true);
    expect(isPairingPath("/pair")).toBe(true);
    expect(isPairingPath("/relay")).toBe(true);
    expect(isPairingPath("https://example.com/pair?i=abc")).toBe(false);
    expect(isPairingPath("/settings")).toBe(false);
    expect(isPairingPath("/pairing-help")).toBe(false);
    expect(isPairingPath("")).toBe(false);
  });
});
