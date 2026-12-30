import { describe, expect, it } from "vitest";
import { consumeCliQuickCall } from "./cliQuickCall";

describe("consumeCliQuickCall", () => {
  const available = (id: string) => id === "codex" || id === "antigravity" || id === "claude";

  it("matches bare @cli to switch provider", () => {
    expect(consumeCliQuickCall("  @codex  ", available)).toEqual({
      matched: true,
      harness: "codex",
      text: "",
    });
  });

  it("extracts trailing prompt text and resolves aliases", () => {
    expect(consumeCliQuickCall("@agy fix failing tests", available)).toEqual({
      matched: true,
      harness: "antigravity",
      text: "fix failing tests",
    });
    expect(consumeCliQuickCall("@cc review this diff", available)).toEqual({
      matched: true,
      harness: "claude",
      text: "review this diff",
    });
  });

  it("ignores unknown names, unavailable CLIs, and non-leading mentions", () => {
    expect(consumeCliQuickCall("@notacli hello", available)).toEqual({
      matched: false,
    });
    expect(consumeCliQuickCall("@grok hello", available)).toEqual({
      matched: false,
    });
    expect(consumeCliQuickCall("please ask @codex", available)).toEqual({
      matched: false,
    });
    expect(consumeCliQuickCall("@codex/config.ts check", available)).toEqual({
      matched: false,
    });
  });
});
