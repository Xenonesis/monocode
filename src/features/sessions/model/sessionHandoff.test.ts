import { describe, expect, it } from "vitest";
import { buildSessionHandoffPrompt } from "./sessionHandoff";

describe("buildSessionHandoffPrompt", () => {
  it("formats metadata, recent messages, and extra task", () => {
    const prompt = buildSessionHandoffPrompt({
      sourceSessionId: "sess_123",
      sourceTitle: "Auth refactor",
      sourceHarness: "codex",
      sourceModel: "gpt-5",
      messages: [
        { role: "user", text: "Update middleware" },
        { role: "assistant", text: "Updated src/auth.ts and added tests." },
      ],
      extraPrompt: "Review the diff and check edge cases.",
    });

    expect(prompt).toContain('Handoff from session sess_123 ("Auth refactor") [codex gpt-5].');
    expect(prompt).toContain("- user: Update middleware");
    expect(prompt).toContain("- assistant: Updated src/auth.ts and added tests.");
    expect(prompt).toContain("Task:\nReview the diff and check edge cases.");
  });

  it("skips empty messages and truncates long entries", () => {
    const longText = "a".repeat(80);
    const prompt = buildSessionHandoffPrompt({
      sourceSessionId: "sess_2",
      messages: [
        { role: "user", text: "   " },
        { role: "assistant", text: longText },
      ],
      maxCharsPerMessage: 20,
    });

    expect(prompt).toContain(`- assistant: ${"a".repeat(20)}...`);
    expect(prompt).toContain("Continue from the context above.");
  });

  it("keeps only the most recent maxMessages entries", () => {
    const prompt = buildSessionHandoffPrompt({
      sourceSessionId: "sess_3",
      messages: [
        { role: "user", text: "m1" },
        { role: "assistant", text: "m2" },
        { role: "user", text: "m3" },
      ],
      maxMessages: 2,
    });

    expect(prompt).not.toContain("- user: m1");
    expect(prompt).toContain("- assistant: m2");
    expect(prompt).toContain("- user: m3");
  });
});
