import { Check, ChevronDown, ChevronRight, CircleAlert, Folder } from "../../../shared/ui/icons";
import { useEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { folderAccent } from "../../../features/sessions/model/sessionFolders";
import type { SessionFolder } from "../../../features/sessions/model/sessionFolders";
import type { SessionSummary } from "../../../features/sessions/data/sessionStore";
import { TAB_GROUP_COLORS } from "../../../features/workspace/model/tabGroups";
import { normalizeHex } from "../../../shared/lib/colorUtils";
import { ColorPickerPopover, ColorSwatchRow } from "../../../shared/ui/ColorPickerPopover";
import { TerminalSpinner } from "../../../features/sessions/ui/TerminalSpinner";

export function FolderColorSwatches({
  colorIndex,
  customColor,
  onChange,
  onCustomChange,
}: {
  colorIndex: number | undefined;
  customColor: string | undefined;
  onChange: (index: number | null) => void;
  onCustomChange: (color: string) => void;
}) {
  const paletteColor =
    colorIndex != null ? TAB_GROUP_COLORS[colorIndex] : TAB_GROUP_COLORS[0];
  const pickerValue =
    customColor ?? normalizeHex(paletteColor ?? TAB_GROUP_COLORS[0]);
  return (
    <div className="px-1 py-1">
      <ColorSwatchRow
        colors={TAB_GROUP_COLORS}
        colorIndex={colorIndex}
        customColor={customColor}
        customPickerOpen
        customHighlighted={customColor != null}
        onPickIndex={(index) => onChange(index === 0 ? null : index)}
      />
      <ColorPickerPopover value={pickerValue} onChange={onCustomChange} />
    </div>
  );
}

export function FolderRow({
  folder,
  sessions,
  expanded,
  dropTarget,
  busy,
  done,
  needsApproval,
  groupIcon,
  label = false,
  dense = false,
  onPointerDown,
  onToggle,
  onContextMenu,
  onRename,
}: {
  folder: Pick<SessionFolder, "name" | "colorIndex" | "customColor">;
  /** A section label, as in the inset sidebar: the name and a caret. */
  label?: boolean;
  /** Sized like the inset sidebar's session cards. */
  dense?: boolean;
  sessions: SessionSummary[];
  expanded: boolean;
  dropTarget: boolean;
  busy: boolean;
  done: boolean;
  needsApproval: boolean;
  groupIcon?: ReactNode;
  onPointerDown?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onToggle: () => void;
  onContextMenu?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onRename?: () => void;
}) {
  const count = sessions.length;
  const accent = folderAccent(folder.colorIndex, folder.customColor);
  if (label)
    return (
      <button
        type="button"
        title={folder.name}
        aria-expanded={expanded}
        data-tauri-drag-region="false"
        onPointerDown={onPointerDown}
        onClick={onToggle}
        onContextMenu={onContextMenu}
        onKeyDown={(event) => {
          if (event.key === "F2" && onRename) {
            event.preventDefault();
            onRename();
          }
        }}
        className={`relative flex h-7 w-full touch-none items-center gap-1.5 rounded-md px-2 text-left text-[12px] font-medium text-content/50 hover:text-content/80 ${
          dropTarget ? "text-content" : ""
        }`}
      >
        {dropTarget ? (
          <div className="pointer-events-none absolute inset-0 rounded-md bg-accent/20" />
        ) : null}
        {accent ? (
          <span
            aria-hidden
            className="relative size-1.5 shrink-0 rounded-full"
            style={{ background: accent }}
          />
        ) : null}
        <span className="relative min-w-0 truncate">{folder.name}</span>
        <ChevronDown
          className={`relative size-3 shrink-0 transition-transform motion-reduce:transition-none ${
            expanded ? "" : "-rotate-90"
          }`}
          strokeWidth={2}
        />
        <span className="relative ml-auto flex shrink-0 items-center gap-1 text-[11px] tabular-nums">
          {!expanded && needsApproval ? (
            <CircleAlert className="size-3 text-amber-400" strokeWidth={1.75} />
          ) : !expanded && busy ? (
            <TerminalSpinner className="inline-block w-3 select-none text-center text-[11px] leading-none text-accent" />
          ) : !expanded && done ? (
            <Check className="size-3 text-emerald-400" strokeWidth={2.25} />
          ) : null}
          {expanded ? null : <span>{count}</span>}
        </span>
      </button>
    );
  return (
    <button
      type="button"
      title={folder.name}
      aria-expanded={expanded}
      data-tauri-drag-region="false"
      onPointerDown={onPointerDown}
      onClick={onToggle}
      onContextMenu={onContextMenu}
      onKeyDown={(event) => {
        if (event.key === "F2" && onRename) {
          event.preventDefault();
          onRename();
        }
      }}
      className={`group relative flex w-full touch-none items-center ${
        dense ? "gap-2" : "gap-1.5"
      } px-2 h-8 text-left ${expanded || dense ? "rounded-md" : ""} ${
        dropTarget
          ? "text-content"
          : dense
            ? // Muted like the links above it, Search through Automations.
              "text-content/50 hover:bg-content/10 hover:text-content"
            : expanded
              ? "text-content hover:bg-content/10"
              : "text-content/80 hover:bg-content/10 hover:text-content"
      }`}
    >
      {dropTarget ? (
        <div className="pointer-events-none absolute inset-0 rounded-md bg-accent/20" />
      ) : null}
      <span
        className={`relative grid size-4 shrink-0 place-items-center ${
          dense ? "opacity-70" : accent ? "" : "text-content/50"
        }`}
        style={accent ? { color: accent } : undefined}
      >
        {expanded ? (
          groupIcon ? (
            <>
              <span className="group-hover:hidden group-focus-visible:hidden">
                {groupIcon}
              </span>
              <ChevronDown
                className={`hidden ${dense ? "size-4" : "size-3.5 text-content"} group-hover:block group-focus-visible:block`}
                strokeWidth={1.75}
              />
            </>
          ) : (
            <ChevronDown
              className={dense ? "size-4" : "size-3.5 text-content"}
              strokeWidth={1.75}
            />
          )
        ) : (
          <>
            <span className="group-hover:hidden group-focus-visible:hidden">
              {groupIcon ?? (
                <Folder
                  className={dense ? "size-4" : "size-3.5 text-content"}
                  strokeWidth={1.75}
                />
              )}
            </span>
            <ChevronRight
              className={`hidden ${dense ? "size-4" : "size-3.5 text-content"} group-hover:block group-focus-visible:block`}
              strokeWidth={1.75}
            />
          </>
        )}
      </span>
      <span
        className={`relative min-w-0 flex-1 truncate ${
          dense
            ? "text-sm font-medium leading-tight"
            : "text-[13px] font-semibold leading-snug text-content"
        }`}
      >
        {folder.name}
      </span>
      <span
        className={`relative flex shrink-0 items-center gap-1 text-[11px] tabular-nums ${
          dense ? "text-content/40" : "text-content/45"
        }`}
      >
        {!expanded && needsApproval ? (
          <CircleAlert className="size-3 text-amber-400" strokeWidth={1.75} />
        ) : !expanded && busy ? (
          <TerminalSpinner className="inline-block w-3 select-none text-center text-[11px] leading-none text-accent" />
        ) : !expanded && done ? (
          <Check className="size-3 text-emerald-400" strokeWidth={2.25} />
        ) : null}
        <span>{count}</span>
      </span>
    </button>
  );
}

export function FolderRenameRow({
  folder,
  memberCount,
  dropTarget,
  onCommit,
  onCancel,
}: {
  folder: SessionFolder;
  memberCount: number;
  dropTarget: boolean;
  onCommit: (name: string) => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const [value, setValue] = useState(folder.name);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  const finish = (success: boolean) => {
    if (finished.current) return;
    if (success) {
      const trimmed = value.trim();
      if (!trimmed) {
        onCancel();
        return;
      }
      finished.current = true;
      onCommit(trimmed);
      return;
    }
    finished.current = true;
    onCancel();
  };

  return (
    <div
      className={`relative flex w-full items-center gap-1.5 px-2 py-1.5 ${
        dropTarget ? "" : "text-content"
      }`}
    >
      {dropTarget ? (
        <div className="pointer-events-none absolute inset-0 rounded-md bg-accent/20" />
      ) : null}
      <span className="relative grid size-4 shrink-0 place-items-center text-content/50">
        <ChevronDown className="size-3.5" strokeWidth={1.75} />
      </span>
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finish(true);
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            finish(false);
          }
        }}
        className="relative min-w-0 flex-1 rounded bg-content/10 px-2 py-0.5 text-[13px] font-semibold leading-snug text-content outline-none ring-1 ring-accent/40"
      />
      <span className="relative shrink-0 text-[11px] tabular-nums text-content/45">
        {memberCount}
      </span>
    </div>
  );
}
