import { useMemo, useState } from "react";
import {
  buildSessionHandoffPrompt,
  type HandoffMessage,
} from "../model/sessionHandoff";

export interface HandoffProviderOption {
  id: string;
  label: string;
  models?: { id: string; label?: string }[];
}

export interface SessionHandoffSubmitPayload {
  provider: string;
  model?: string;
  prompt: string;
  worktreeCwd?: string;
}

export interface SessionHandoffModalProps {
  open: boolean;
  sourceSessionId: string;
  sourceTitle?: string;
  sourceHarness?: string;
  sourceModel?: string;
  messages: HandoffMessage[];
  providers: HandoffProviderOption[];
  defaultWorktreeCwd?: string;
  onClose: () => void;
  onSubmit: (payload: SessionHandoffSubmitPayload) => void | Promise<void>;
}

/**
 * Compact modal for handing off the active session's recent context to a new
 * session running on another harness provider.
 */
export function SessionHandoffModal({
  open,
  sourceSessionId,
  sourceTitle,
  sourceHarness,
  sourceModel,
  messages,
  providers,
  defaultWorktreeCwd,
  onClose,
  onSubmit,
}: SessionHandoffModalProps) {
  const defaultProvider = useMemo(() => {
    const other = providers.find((p) => p.id !== sourceHarness);
    return (other ?? providers[0])?.id ?? "";
  }, [providers, sourceHarness]);

  const [provider, setProvider] = useState(defaultProvider);
  const [model, setModel] = useState("");
  const [extraPrompt, setExtraPrompt] = useState("");
  const [worktreeCwd, setWorktreeCwd] = useState(defaultWorktreeCwd ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedProvider = providers.find((p) => p.id === provider) ?? providers[0];
  const models = selectedProvider?.models ?? [];

  const previewPrompt = useMemo(
    () =>
      buildSessionHandoffPrompt({
        sourceSessionId,
        sourceTitle,
        sourceHarness,
        sourceModel,
        messages,
        extraPrompt,
      }),
    [sourceSessionId, sourceTitle, sourceHarness, sourceModel, messages, extraPrompt],
  );

  if (!open) return null;

  async function handleSubmit() {
    if (!selectedProvider || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        provider: selectedProvider.id,
        model: model.trim() || undefined,
        prompt: previewPrompt,
        worktreeCwd: worktreeCwd.trim() || undefined,
      });
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Handoff session to another harness"
    >
      <div className="w-full max-w-lg rounded-xl border border-white/10 bg-zinc-900 p-5 text-zinc-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">Handoff to another harness</h2>
            <p className="text-xs text-zinc-400">
              Start a new session with recent context from this thread.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-xs text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
          >
            Close
          </button>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs">
              <span className="mb-1 block text-zinc-400">Target harness</span>
              <select
                value={selectedProvider?.id ?? ""}
                onChange={(e) => {
                  setProvider(e.target.value);
                  setModel("");
                }}
                className="w-full rounded-md border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs">
              <span className="mb-1 block text-zinc-400">Model (optional)</span>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-md border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100"
              >
                <option value="">Default model</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label ?? m.id}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-xs">
            <span className="mb-1 block text-zinc-400">
              Worktree path (optional, blank = current checkout)
            </span>
            <input
              type="text"
              value={worktreeCwd}
              onChange={(e) => setWorktreeCwd(e.target.value)}
              placeholder="Current checkout"
              className="w-full rounded-md border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600"
            />
          </label>

          <label className="block text-xs">
            <span className="mb-1 block text-zinc-400">Follow-up task (optional)</span>
            <textarea
              value={extraPrompt}
              onChange={(e) => setExtraPrompt(e.target.value)}
              rows={2}
              placeholder="e.g. Review the changes and run focused tests"
              className="w-full rounded-md border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600"
            />
          </label>

          <div className="text-xs">
            <span className="mb-1 block text-zinc-400">Prompt preview</span>
            <pre className="max-h-36 overflow-auto whitespace-pre-wrap rounded-md border border-white/10 bg-zinc-950 p-2.5 text-[11px] text-zinc-300">
              {previewPrompt}
            </pre>
          </div>
          {error ? (
            <div
              role="alert"
              className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300"
            >
              {error}
            </div>
          ) : null}
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-white/10 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedProvider || submitting}
            onClick={handleSubmit}
            className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {submitting ? "Starting..." : "Start handoff"}
          </button>
        </div>
      </div>
    </div>
  );
}
