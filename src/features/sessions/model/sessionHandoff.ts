export interface HandoffMessage {
  role: string;
  text?: string;
}

export interface BuildSessionHandoffPromptInput {
  sourceSessionId: string;
  sourceTitle?: string;
  sourceHarness?: string;
  sourceModel?: string;
  messages: HandoffMessage[];
  extraPrompt?: string;
  maxMessages?: number;
  maxCharsPerMessage?: number;
}

const DEFAULT_MAX_MESSAGES = 6;
const DEFAULT_MAX_CHARS = 600;

/**
 * Builds a compact, editable handoff prompt from a source session so another
 * harness session can continue the work without replaying the full transcript.
 */
export function buildSessionHandoffPrompt(
  input: BuildSessionHandoffPromptInput,
): string {
  const maxMessages = input.maxMessages ?? DEFAULT_MAX_MESSAGES;
  const maxChars = input.maxCharsPerMessage ?? DEFAULT_MAX_CHARS;

  let header = `Handoff from session ${input.sourceSessionId}`;
  const title = input.sourceTitle?.trim();
  if (title) {
    header += ` ("${title}")`;
  }
  const harnessPart = [input.sourceHarness?.trim(), input.sourceModel?.trim()]
    .filter(Boolean)
    .join(" ");
  if (harnessPart) {
    header += ` [${harnessPart}]`;
  }
  header += ".";

  const excerpts = input.messages
    .filter((msg) => typeof msg.text === "string" && msg.text.trim().length > 0)
    .slice(-maxMessages)
    .map((msg) => {
      const trimmed = (msg.text ?? "").trim();
      const snippet =
        trimmed.length > maxChars
          ? `${trimmed.slice(0, maxChars)}...`
          : trimmed;
      return `- ${msg.role || "message"}: ${snippet}`;
    });

  const sections = [header];
  if (excerpts.length > 0) {
    sections.push(`Recent context:\n${excerpts.join("\n")}`);
  }

  const extra = input.extraPrompt?.trim();
  if (extra) {
    sections.push(`Task:\n${extra}`);
  } else {
    sections.push("Continue from the context above.");
  }

  return sections.join("\n\n");
}
