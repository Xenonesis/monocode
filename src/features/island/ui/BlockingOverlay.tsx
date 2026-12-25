import { useState } from "react";
import type { UserQuestionReply } from "../../sessions/model/userQuestion";
import type { IslandAction, IslandAttentionItem } from "../model/types";

type Props = {
  items: IslandAttentionItem[];
  index: number;
  busy: boolean;
  error: string | null;
  onIndexChange: (next: number) => void;
  onDispatch: (action: IslandAction) => Promise<void>;
  onCollapse: () => void;
  onFocusableChange: (focusable: boolean) => void;
  onShowSessions: () => void;
};

export function BlockingOverlay({
  items,
  index,
  busy,
  error,
  onIndexChange,
  onDispatch,
  onCollapse,
  onFocusableChange,
  onShowSessions,
}: Props) {
  const safeIndex = items.length > 0 ? Math.min(index, items.length - 1) : 0;
  const item = items[safeIndex];
  const [denyNoteOpen, setDenyNoteOpen] = useState(false);
  const [denyNote, setDenyNote] = useState("");
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});

  if (!item) return null;

  const isApproval = item.priority === "awaiting_approval";
  const isQuestion = item.priority === "awaiting_question";
  const isCi = item.priority === "ci_failed";
  const isExternal = item.source === "external";

  const openTarget = () => {
    if (isExternal && item.externalSessionId) {
      void onDispatch({
        kind: "externalOpenInPulseCode",
        externalSessionId: item.externalSessionId,
        harness: item.cli ?? "claude",
        cwd: item.cwd,
      });
      return;
    }
    if (isCi && item.repo && item.prNumber != null) {
      void onDispatch({
        kind: "focusCiPr",
        windowLabel: item.windowLabel,
        cwd: item.cwd,
        repo: item.repo,
        number: item.prNumber,
      });
      return;
    }
    if (item.sessionId) {
      void onDispatch({
        kind: "focusSession",
        windowLabel: item.windowLabel,
        sessionId: item.sessionId,
        tabId: item.tabId,
        cwd: item.cwd,
      });
    }
  };

  const toggleOption = (qId: string, optId: string, multi: boolean) => {
    setAnswers((prev) => {
      const current = prev[qId] ?? [];
      if (!multi) return { ...prev, [qId]: [optId] };
      return {
        ...prev,
        [qId]: current.includes(optId)
          ? current.filter((v) => v !== optId)
          : [...current, optId],
      };
    });
  };

  const submitQuestion = () => {
    if (!item.sessionId || item.requestId == null) return;
    const questions = item.questions ?? [];
    const nextAnswers: Record<string, string[]> = {};
    const nextCustom: Record<string, string> = {};
    let hasAny = false;
    for (const q of questions) {
      const selected = answers[q.id] ?? [];
      const custom = customAnswers[q.id]?.trim();
      if (selected.length > 0) {
        nextAnswers[q.id] = selected;
        hasAny = true;
      }
      if (custom) {
        nextCustom[q.id] = custom;
        hasAny = true;
      }
    }
    const reply: UserQuestionReply = hasAny
      ? {
          kind: "answered",
          answers: nextAnswers,
          ...(Object.keys(nextCustom).length > 0 ? { custom: nextCustom } : {}),
        }
      : { kind: "skipped" };

    onFocusableChange(false);
    void onDispatch({
      kind: "answerQuestion",
      windowLabel: item.windowLabel,
      sessionId: item.sessionId,
      requestId: item.requestId,
      reply,
    });
  };

  const submitApproval = (decision: "allow" | "deny", feedback?: string) => {
    if (isExternal) {
      if (!item.externalSessionId || !item.hookRequestId) return;
      onFocusableChange(false);
      setDenyNoteOpen(false);
      setDenyNote("");
      void onDispatch({
        kind: "externalRespondApproval",
        externalSessionId: item.externalSessionId,
        hookRequestId: item.hookRequestId,
        decision,
        ...(feedback && feedback.trim() ? { reason: feedback.trim() } : {}),
      });
      return;
    }
    if (!item.sessionId || item.requestId == null) return;
    onFocusableChange(false);
    setDenyNoteOpen(false);
    setDenyNote("");
    void onDispatch({
      kind: "respondApproval",
      windowLabel: item.windowLabel,
      sessionId: item.sessionId,
      requestId: item.requestId,
      decision,
      ...(feedback && feedback.trim() ? { feedback: feedback.trim() } : {}),
    });
  };

  const badgeLabel = isApproval
    ? "Approval"
    : isQuestion
      ? "Question"
      : isCi
        ? "CI Failed"
        : "Completed";

  const badgeColor = isApproval
    ? "bg-amber-400/20 text-amber-300"
    : isQuestion
      ? "bg-sky-400/20 text-sky-300"
      : isCi
        ? "bg-rose-400/20 text-rose-300"
        : "bg-emerald-400/20 text-emerald-300";

  return (
    <div className="flex w-full max-w-[496px] flex-col gap-2.5 rounded-b-2xl border-x border-b border-white/14 bg-[#0e0e12] p-3.5 text-white shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
      <div className="flex items-center gap-2">
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${badgeColor}`}
        >
          {badgeLabel}
        </span>
        {isExternal ? (
          <span className="shrink-0 rounded-full border border-white/15 bg-white/8 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-white/75 uppercase">
            External CLI
          </span>
        ) : null}
        <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white/90">
          {item.projectLabel} · {item.title}
        </span>
        {items.length > 1 ? (
          <div className="flex shrink-0 items-center gap-1 text-[10px] text-white/65 tabular-nums">
            <button
              type="button"
              disabled={safeIndex <= 0}
              onClick={() => onIndexChange(safeIndex - 1)}
              className="rounded px-1 py-0.5 hover:bg-white/10 disabled:opacity-35"
              aria-label="Previous alert"
            >
              ‹
            </button>
            <span>
              {safeIndex + 1} / {items.length}
            </span>
            <button
              type="button"
              disabled={safeIndex >= items.length - 1}
              onClick={() => onIndexChange(safeIndex + 1)}
              className="rounded px-1 py-0.5 hover:bg-white/10 disabled:opacity-35"
              aria-label="Next alert"
            >
              ›
            </button>
          </div>
        ) : null}
        <button
          type="button"
          onClick={onShowSessions}
          className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] text-white/60 hover:bg-white/10 hover:text-white"
        >
          All
        </button>
        <button
          type="button"
          onClick={onCollapse}
          className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] text-white/55 hover:bg-white/10 hover:text-white"
          aria-label="Collapse"
        >
          ×
        </button>
      </div>

      <div className="text-[12px] leading-snug text-white/85">
        {item.subtitle}
      </div>

      {isApproval && item.toolPreview ? (
        <pre className="max-h-[120px] overflow-auto rounded-lg border border-white/10 bg-black/45 px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all text-white/80">
          {item.toolPreview}
        </pre>
      ) : null}

      {isApproval && denyNoteOpen ? (
        <div className="flex flex-col gap-2">
          <input
            type="text"
            autoFocus
            value={denyNote}
            onMouseDown={(e) => {
              const el = e.currentTarget;
              onFocusableChange(true);
              window.setTimeout(() => el.focus(), 40);
            }}
            onFocus={() => onFocusableChange(true)}
            onBlur={() => onFocusableChange(false)}
            onChange={(e) => setDenyNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submitApproval("deny", denyNote);
              }
            }}
            placeholder="Optional note to send as follow-up..."
            className="w-full rounded-lg border border-white/15 bg-white/6 px-2.5 py-1.5 text-[12px] text-white outline-none placeholder:text-white/40 focus:border-amber-400/60"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                onFocusableChange(false);
                setDenyNoteOpen(false);
              }}
              className="rounded-lg px-2.5 py-1 text-[11px] text-white/65 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => submitApproval("deny", denyNote)}
              className="rounded-lg bg-rose-500/90 px-3 py-1 text-[11px] font-medium text-white hover:bg-rose-500 disabled:opacity-50"
            >
              Deny & Send Note
            </button>
          </div>
        </div>
      ) : null}

      {isQuestion && item.questions ? (
        <div className="flex max-h-[240px] flex-col gap-2.5 overflow-auto pr-0.5">
          {item.questions.map((q) => (
            <div key={q.id} className="flex flex-col gap-1.5">
              <div className="text-[11px] font-medium text-white/90">
                {q.prompt}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {q.options.map((opt) => {
                  const active = (answers[q.id] ?? []).includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleOption(q.id, opt.id, q.multiSelect)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] transition-colors ${
                        active
                          ? "border-sky-400/70 bg-sky-400/20 text-sky-100"
                          : "border-white/12 bg-white/5 text-white/80 hover:bg-white/10"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {q.allowCustom ? (
                <input
                  type="text"
                  value={customAnswers[q.id] ?? ""}
                  onMouseDown={(e) => {
                    const el = e.currentTarget;
                    onFocusableChange(true);
                    window.setTimeout(() => el.focus(), 40);
                  }}
                  onFocus={() => onFocusableChange(true)}
                  onBlur={() => onFocusableChange(false)}
                  onChange={(e) =>
                    setCustomAnswers((prev) => ({
                      ...prev,
                      [q.id]: e.target.value,
                    }))
                  }
                  placeholder="Custom answer..."
                  className="w-full rounded-lg border border-white/12 bg-white/6 px-2.5 py-1 text-[11px] text-white outline-none placeholder:text-white/40 focus:border-sky-400/60"
                />
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-rose-400/30 bg-rose-500/12 px-2.5 py-1.5 text-[11px] text-rose-200">
          {error}
        </div>
      ) : null}

      <div className="flex items-center gap-2 pt-0.5">
        {isApproval && !denyNoteOpen ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => submitApproval("allow")}
              className="rounded-lg bg-emerald-500/90 px-3 py-1 text-[11px] font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
            >
              Allow
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => submitApproval("deny")}
              className="rounded-lg bg-rose-500/20 px-3 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/30 disabled:opacity-50"
            >
              Deny
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDenyNoteOpen(true);
                onFocusableChange(true);
              }}
              className="rounded-lg bg-white/8 px-2.5 py-1 text-[11px] text-white/75 hover:bg-white/14 disabled:opacity-50"
            >
              Deny with note
            </button>
          </>
        ) : isQuestion ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={submitQuestion}
              className="rounded-lg bg-sky-400/90 px-3 py-1 text-[11px] font-semibold text-black hover:bg-sky-300 disabled:opacity-50"
            >
              Send Answer
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (!item.sessionId || item.requestId == null) return;
                onFocusableChange(false);
                void onDispatch({
                  kind: "answerQuestion",
                  windowLabel: item.windowLabel,
                  sessionId: item.sessionId,
                  requestId: item.requestId,
                  reply: { kind: "skipped" },
                });
              }}
              className="rounded-lg bg-white/8 px-2.5 py-1 text-[11px] text-white/75 hover:bg-white/14 disabled:opacity-50"
            >
              Skip
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void onDispatch({
                kind: "dismissAttention",
                windowLabel: item.windowLabel,
                id: item.id,
              })
            }
            className="rounded-lg bg-white/8 px-2.5 py-1 text-[11px] text-white/75 hover:bg-white/14 disabled:opacity-50"
          >
            Dismiss
          </button>
        )}

        <button
          type="button"
          onClick={openTarget}
          className="ml-auto rounded-lg px-2.5 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white"
        >
          Open in PulseCode
        </button>
      </div>
    </div>
  );
}
