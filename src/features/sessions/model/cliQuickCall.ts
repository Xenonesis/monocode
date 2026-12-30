import { HARNESSES, type HarnessId } from "./session";

export type CliQuickCall =
  | { matched: false }
  | { matched: true; harness: HarnessId; text: string };

const CLI_ALIASES: Record<string, HarnessId> = {
  agy: "antigravity",
  cc: "claude",
  "claude-code": "claude",
  "open-code": "opencode",
  "grok-build": "grok",
};

const HARNESS_SET = new Set<string>(HARNESSES);

function resolveHarnessAlias(raw: string): HarnessId | null {
  const key = raw.toLowerCase();
  if (key in CLI_ALIASES) return CLI_ALIASES[key];
  if (HARNESS_SET.has(key)) return key as HarnessId;
  return null;
}

/**
 * Parse a leading `@<cli>` quick-call prefix such as `@codex fix tests` or
 * bare `@claude`. Returns `{ matched: false }` unless the alias resolves to
 * a known harness that passes `isAvailable`.
 */
export function consumeCliQuickCall(
  input: string,
  isAvailable: (harness: HarnessId) => boolean,
): CliQuickCall {
  const match = input.match(/^\s*@([a-z0-9-]+)(?:\s+([\s\S]*))?$/i);
  if (!match) return { matched: false };
  const harness = resolveHarnessAlias(match[1]);
  if (!harness || !isAvailable(harness)) return { matched: false };
  return {
    matched: true,
    harness,
    text: (match[2] ?? "").trim(),
  };
}
