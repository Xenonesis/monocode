import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Folder,
  RotateCcw,
} from "../../../shared/ui/icons";
import {
  basename,
  listDir,
  revealPath,
  type FsEntry,
} from "../../../platform/tauri/fs";
import { displayPath } from "../../../shared/lib/paths";
import { FileTypeIcon } from "./FileTypeIcon";

type Props = {
  path: string;
  cwd: string;
  onOpenFile?: (path: string) => void;
};

type FolderLoadState =
  | { status: "loading" }
  | { status: "ready"; entries: FsEntry[] }
  | { status: "error"; message: string };

function sortEntries(entries: FsEntry[]): FsEntry[] {
  return [...entries].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });
}

export function FolderView({ path, cwd, onOpenFile }: Props) {
  const [history, setHistory] = useState<string[]>([path]);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<FolderLoadState>({ status: "loading" });

  useEffect(() => {
    setHistory([path]);
  }, [path]);

  const currentPath = history[history.length - 1] ?? path;
  const canGoBack = history.length > 1;

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    listDir(currentPath).then(
      (entries) => {
        if (cancelled) return;
        setState({ status: "ready", entries: sortEntries(entries) });
      },
      (cause: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          message: cause instanceof Error ? cause.message : String(cause),
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [currentPath, reloadKey]);

  const goBack = useCallback(() => {
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, []);

  const openEntry = useCallback(
    (entry: FsEntry) => {
      if (entry.isDir) {
        setHistory((prev) => [...prev, entry.path]);
      } else {
        onOpenFile?.(entry.path);
      }
    },
    [onOpenFile],
  );

  const shownPath = displayPath(currentPath, cwd);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-surface">
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-stroke px-3">
        <div className="flex min-w-0 items-center gap-1.5">
          {canGoBack ? (
            <button
              type="button"
              onClick={goBack}
              aria-label="Back to parent folder"
              className="flex size-6 shrink-0 items-center justify-center rounded text-content/65 hover:bg-content/10 hover:text-content"
            >
              <ChevronLeft className="size-3.5" strokeWidth={1.75} />
            </button>
          ) : null}
          <Folder
            className="size-3.5 shrink-0 text-content/55"
            strokeWidth={1.75}
          />
          <span
            className="truncate text-[12px] font-medium text-content"
            title={currentPath}
          >
            {shownPath || basename(currentPath)}
          </span>
          {state.status === "ready" ? (
            <span className="shrink-0 text-[11px] text-content/45">
              ({state.entries.length})
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            aria-label="Refresh folder"
            className="flex h-6 items-center gap-1 rounded px-2 text-[11px] text-content/70 hover:bg-content/10 hover:text-content"
          >
            <RotateCcw className="size-3" strokeWidth={1.75} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              void revealPath(currentPath);
            }}
            className="flex h-6 items-center gap-1 rounded bg-content/10 px-2 text-[11px] text-content hover:bg-content/15"
          >
            Reveal
          </button>
        </div>
      </div>

      {state.status === "loading" ? (
        <div className="grid flex-1 place-items-center text-[12px] text-content/45">
          Opening {basename(currentPath)}…
        </div>
      ) : state.status === "error" ? (
        <div className="grid flex-1 place-items-center p-6">
          <div className="max-w-md text-center">
            <AlertCircle className="mx-auto mb-3 size-5 text-red-400" />
            <p className="text-[13px] text-content">
              Couldn’t open {basename(currentPath)}
            </p>
            <p className="mt-1 text-[12px] leading-5 text-content/50">
              {state.message}
            </p>
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              className="mx-auto mt-4 flex h-7 items-center gap-1.5 rounded-md bg-content/10 px-2.5 text-[12px] text-content hover:bg-content/15"
            >
              <RotateCcw className="size-3" strokeWidth={1.75} />
              Retry
            </button>
          </div>
        </div>
      ) : state.entries.length === 0 ? (
        <div className="grid flex-1 place-items-center text-[12px] text-content/45">
          Empty folder
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {state.entries.map((entry) => (
            <button
              key={entry.path}
              type="button"
              onClick={() => openEntry(entry)}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[12px] text-content/85 hover:bg-content/8 hover:text-content"
            >
              <FileTypeIcon
                name={entry.name}
                isDir={entry.isDir}
                size={15}
              />
              <span className="min-w-0 flex-1 truncate">{entry.name}</span>
              {entry.isDir ? (
                <ChevronRight
                  className="size-3.5 shrink-0 text-content/35"
                  strokeWidth={1.75}
                />
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
