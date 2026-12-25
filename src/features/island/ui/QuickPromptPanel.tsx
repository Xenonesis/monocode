import { useEffect, useRef, useState } from "react";
import { formatByteSize } from "../model/dropShelf";
import { saveIslandQuickPromptFocusOnLaunch } from "../model/preferences";
import type { IslandDropFile, IslandRecentProject } from "../model/types";

const QUICK_HARNESS_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "claude", label: "Claude" },
  { id: "codex", label: "Codex" },
  { id: "gemini", label: "Gemini" },
  { id: "opencode", label: "OpenCode" },
  { id: "cursor", label: "Cursor" },
  { id: "pi", label: "Pi" },
  { id: "omp", label: "OMP" },
];

type Props = {
  recentProjects: IslandRecentProject[];
  defaultHarness?: string;
  defaultCwd?: string;
  attachedFiles: IslandDropFile[];
  focusOnLaunch: boolean;
  busy: boolean;
  error: string | null;
  focusNonce: number;
  onFocusOnLaunchChange: (value: boolean) => void;
  onRemoveFile: (path: string) => void;
  onSubmit: (payload: {
    prompt: string;
    cwd: string;
    harness: string;
    model?: string;
    draft: boolean;
    reveal: boolean;
  }) => Promise<void>;
  onFocusableChange: (focusable: boolean) => void;
  onCollapse: () => void;
};

export function QuickPromptPanel({
  recentProjects,
  defaultHarness,
  defaultCwd,
  attachedFiles,
  focusOnLaunch,
  busy,
  error,
  focusNonce,
  onFocusOnLaunchChange,
  onRemoveFile,
  onSubmit,
  onFocusableChange,
  onCollapse,
}: Props) {
  const [prompt, setPrompt] = useState("");
  const [cwd, setCwd] = useState(
    () => defaultCwd || recentProjects[0]?.cwd || "",
  );
  const [harness, setHarness] = useState(
    () => defaultHarness || recentProjects[0]?.defaultHarness || "claude",
  );
  const [model, setModel] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!cwd && recentProjects[0]?.cwd) {
      setCwd(recentProjects[0].cwd);
    }
  }, [cwd, recentProjects]);

  useEffect(() => {
    onFocusableChange(true);
    let userInteracted = false;
    const markInteracted = () => {
      userInteracted = true;
    };
    const focusTextarea = () => {
      if (userInteracted) return;
      textareaRef.current?.focus();
    };
    const raf = window.requestAnimationFrame(focusTextarea);
    const t1 = window.setTimeout(focusTextarea, 40);
    const t2 = window.setTimeout(focusTextarea, 140);
    const t3 = window.setTimeout(focusTextarea, 280);
    const t4 = window.setTimeout(focusTextarea, 450);
    window.addEventListener("focus", focusTextarea);
    window.addEventListener("pointerdown", markInteracted, { capture: true, once: true });
    window.addEventListener("keydown", markInteracted, { capture: true, once: true });
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.removeEventListener("focus", focusTextarea);
      window.removeEventListener("pointerdown", markInteracted, { capture: true });
      window.removeEventListener("keydown", markInteracted, { capture: true });
    };
  }, [focusNonce, onFocusableChange]);

  const canSubmit = (prompt.trim().length > 0 || attachedFiles.length > 0) && Boolean(cwd.trim()) && !busy;

  const triggerSubmit = (draft: boolean) => {
    if (!canSubmit) return;
    void onSubmit({
      prompt: prompt.trim(),
      cwd: cwd.trim(),
      harness,
      model: model.trim() || undefined,
      draft,
      reveal: focusOnLaunch,
    }).then(() => {
      setPrompt("");
      setModel("");
    });
  };

  return (
    <div className="flex w-full max-w-[496px] flex-col gap-2.5 rounded-b-2xl border-x border-b border-white/14 bg-[#0e0e12] p-3 text-white shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
      <div className="flex items-center gap-2">
        <span className="text-[12px] font-semibold text-white/95">
          Quick Prompt
        </span>
        <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] text-white/55">
          Ctrl/⌘+Enter to run
        </span>
        <button
          type="button"
          onClick={onCollapse}
          className="ml-auto rounded-md px-1.5 py-0.5 text-[11px] text-white/55 hover:bg-white/10 hover:text-white"
          aria-label="Close Quick Prompt"
        >
          ×
        </button>
      </div>

      <div className="flex items-center gap-2">
        {recentProjects.length > 0 ? (
          <select
            aria-label="Project directory"
            value={cwd}
            onChange={(e) => setCwd(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-white/12 bg-white/6 px-2 py-1 text-[11px] text-white outline-none focus:border-sky-400/60"
          >
            {recentProjects.map((project) => (
              <option
                key={project.cwd}
                value={project.cwd}
                className="bg-[#15151a] text-white"
              >
                {project.name}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            value={cwd}
            onMouseDown={(e) => {
              const el = e.currentTarget;
              onFocusableChange(true);
              window.setTimeout(() => el.focus(), 40);
            }}
            onFocus={() => onFocusableChange(true)}
            onChange={(e) => setCwd(e.target.value)}
            placeholder="Project path…"
            className="min-w-0 flex-1 rounded-lg border border-white/12 bg-white/6 px-2 py-1 text-[11px] text-white outline-none placeholder:text-white/35 focus:border-sky-400/60"
          />
        )}

        <select
          aria-label="Agent harness"
          value={harness}
          onChange={(e) => setHarness(e.target.value)}
          className="shrink-0 rounded-lg border border-white/12 bg-white/6 px-2 py-1 text-[11px] text-white outline-none focus:border-sky-400/60"
        >
          {QUICK_HARNESS_OPTIONS.map((opt) => (
            <option
              key={opt.id}
              value={opt.id}
              className="bg-[#15151a] text-white"
            >
              {opt.label}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={model}
          onMouseDown={(e) => {
            const el = e.currentTarget;
            onFocusableChange(true);
            window.setTimeout(() => el.focus(), 40);
          }}
          onFocus={() => onFocusableChange(true)}
          onChange={(e) => setModel(e.target.value)}
          placeholder="Model (opt)"
          className="w-[100px] shrink-0 rounded-lg border border-white/12 bg-white/6 px-2 py-1 text-[11px] text-white outline-none placeholder:text-white/35 focus:border-sky-400/60"
        />
      </div>

      <textarea
        ref={textareaRef}
        value={prompt}
        rows={3}
        onMouseDown={(e) => {
          const el = e.currentTarget;
          onFocusableChange(true);
          window.setTimeout(() => el.focus(), 40);
        }}
        onFocus={() => onFocusableChange(true)}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            triggerSubmit(false);
          }
        }}
        placeholder="Ask an agent to do something from anywhere…"
        className="w-full resize-none rounded-xl border border-white/12 bg-white/5 px-2.5 py-2 text-[12px] text-white outline-none placeholder:text-white/35 focus:border-sky-400/60"
      />

      {attachedFiles.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {attachedFiles.map((file) => (
            <span
              key={file.path}
              className="inline-flex max-w-full items-center gap-1 rounded-full border border-white/10 bg-white/8 px-2 py-0.5 text-[10px] text-white/85"
            >
              <span className="truncate">{file.name}</span>
              <span className="text-white/45">
                {file.isDir ? "dir" : formatByteSize(file.size)}
              </span>
              <button
                type="button"
                onClick={() => onRemoveFile(file.path)}
                className="text-white/50 hover:text-white"
                aria-label={`Remove ${file.name}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-rose-400/30 bg-rose-500/12 px-2.5 py-1.5 text-[11px] text-rose-200">
          {error}
        </div>
      ) : null}

      <div className="flex items-center gap-2 pt-0.5">
        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-white/65">
          <input
            type="checkbox"
            checked={focusOnLaunch}
            onChange={(e) => {
              saveIslandQuickPromptFocusOnLaunch(e.target.checked);
              onFocusOnLaunchChange(e.target.checked);
            }}
            className="size-3.5 accent-sky-500"
          />
          Focus workspace on launch
        </label>
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => triggerSubmit(true)}
          className="ml-auto rounded-lg border border-white/14 bg-white/8 px-2.5 py-1.5 text-[11px] font-medium text-white/90 hover:bg-white/14 disabled:opacity-40"
        >
          Save as Draft
        </button>
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => triggerSubmit(false)}
          className="rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-400 disabled:opacity-40"
        >
          {busy ? "Sending…" : "Run"}
        </button>
      </div>
    </div>
  );
}
