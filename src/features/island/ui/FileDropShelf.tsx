import {
  formatByteSize,
  ISLAND_MAX_SHELF_BYTES,
  ISLAND_MAX_SHELF_FILES,
  totalShelfBytes,
} from "../model/dropShelf";
import type { IslandDropFile, IslandSessionItem } from "../model/types";

type Props = {
  files: IslandDropFile[];
  sessions: IslandSessionItem[];
  targetSessionId?: string;
  dragOver: boolean;
  busy: boolean;
  error: string | null;
  statusMessage: string | null;
  onTargetChange: (sessionId: string) => void;
  onRemoveFile: (path: string) => void;
  onClear: () => void;
  onAttach: () => void;
  onAttachAndQuickPrompt: () => void;
  onCollapse: () => void;
};

export function FileDropShelf({
  files,
  sessions,
  targetSessionId,
  dragOver,
  busy,
  error,
  statusMessage,
  onTargetChange,
  onRemoveFile,
  onClear,
  onAttach,
  onAttachAndQuickPrompt,
  onCollapse,
}: Props) {
  const activeTarget =
    sessions.find((s) => s.id === targetSessionId) ?? sessions[0];
  const bytes = totalShelfBytes(files);

  return (
    <div
      className={`flex w-full max-w-[464px] flex-col gap-2.5 rounded-b-2xl border-x border-b p-3 text-white shadow-[0_6px_18px_rgba(0,0,0,0.45)] backdrop-blur-2xl transition-colors ${
        dragOver
          ? "border-sky-400/70 bg-[#0e1620]/96"
          : "border-white/14 bg-[#0e0e12]/96"
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="text-[12px] font-semibold text-white/90">
          {dragOver ? "Drop to stage files" : "File Drop Shelf"}
        </span>
        <span className="rounded-full bg-white/8 px-2 py-0.5 font-mono text-[10px] text-white/65 tabular-nums">
          {files.length}/{ISLAND_MAX_SHELF_FILES} · {formatByteSize(bytes)}
        </span>
        <button
          type="button"
          onClick={onCollapse}
          className="ml-auto rounded-md px-1.5 py-0.5 text-[11px] text-white/55 hover:bg-white/10 hover:text-white"
          aria-label="Close file drop shelf"
        >
          ×
        </button>
      </div>

      {sessions.length > 0 ? (
        <div className="flex items-center gap-2 text-[11px]">
          <span className="shrink-0 text-white/50">Target:</span>
          {sessions.length > 1 ? (
            <select
              aria-label="Target session for attachments"
              value={activeTarget?.id ?? ""}
              onChange={(e) => onTargetChange(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-white/12 bg-white/6 px-2 py-1 text-[11px] text-white outline-none focus:border-sky-400/60"
            >
              {sessions.map((session) => (
                <option
                  key={`${session.windowLabel ?? "main"}:${session.id}`}
                  value={session.id}
                  className="bg-[#15151a] text-white"
                >
                  {session.projectName} — {session.title}
                </option>
              ))}
            </select>
          ) : (
            <span className="min-w-0 flex-1 truncate rounded-lg bg-white/6 px-2 py-1 text-white/85">
              {activeTarget?.projectName} — {activeTarget?.title}
            </span>
          )}
        </div>
      ) : (
        <div className="rounded-lg bg-white/5 px-2.5 py-2 text-[11px] text-white/60">
          No open session to attach to directly. You can still launch a Quick Prompt with these files.
        </div>
      )}

      {files.length === 0 ? (
        <div
          className={`flex items-center justify-center rounded-xl border border-dashed px-3 py-5 text-center text-[11px] ${
            dragOver
              ? "border-sky-400/70 bg-sky-400/10 text-sky-200"
              : "border-white/15 bg-white/4 text-white/55"
          }`}
        >
          Drag files or screenshots here (up to {ISLAND_MAX_SHELF_FILES} files,{" "}
          {formatByteSize(ISLAND_MAX_SHELF_BYTES)} max)
        </div>
      ) : (
        <div className="flex max-h-[168px] flex-col gap-1 overflow-auto pr-0.5">
          {files.map((file) => (
            <div
              key={file.path}
              className="flex items-center gap-2 rounded-lg border border-white/8 bg-white/5 px-2.5 py-1.5 text-[11px]"
            >
              <span className="min-w-0 flex-1 truncate font-medium text-white/90">
                {file.name}
              </span>
              <span className="shrink-0 font-mono text-[10px] text-white/50 tabular-nums">
                {file.isDir ? "folder" : formatByteSize(file.size)}
              </span>
              <button
                type="button"
                onClick={() => onRemoveFile(file.path)}
                className="rounded px-1 text-white/45 hover:bg-white/10 hover:text-white"
                aria-label={`Remove ${file.name}`}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {error ? (
        <div className="rounded-lg border border-rose-400/30 bg-rose-500/12 px-2.5 py-1.5 text-[11px] text-rose-200">
          {error}
        </div>
      ) : null}

      {statusMessage ? (
        <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/12 px-2.5 py-1.5 text-[11px] text-emerald-200">
          {statusMessage}
        </div>
      ) : null}

      <div className="flex items-center gap-2 pt-0.5">
        {files.length > 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={onClear}
            className="rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            Clear
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy || files.length === 0}
          onClick={onAttachAndQuickPrompt}
          className="ml-auto rounded-lg border border-white/14 bg-white/8 px-2.5 py-1.5 text-[11px] font-medium text-white/90 hover:bg-white/14 disabled:opacity-40"
        >
          Quick Prompt
        </button>
        <button
          type="button"
          disabled={busy || files.length === 0 || !activeTarget}
          onClick={onAttach}
          className="rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-400 disabled:opacity-40"
        >
          {busy ? "Attaching…" : "Attach to session"}
        </button>
      </div>
    </div>
  );
}
