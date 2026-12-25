import {
  MAX_ATTACHMENTS,
  MAX_EMBED_BYTES,
} from "../../sessions/model/attachments";
import type { IslandDropFile } from "./types";

const SKIP_NAMES = new Set([".ds_store", "thumbs.db", "desktop.ini"]);

export const ISLAND_MAX_SHELF_FILES = MAX_ATTACHMENTS;
export const ISLAND_MAX_SHELF_BYTES = MAX_EMBED_BYTES;

function baseName(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
}

export function totalShelfBytes(files: readonly IslandDropFile[]): number {
  let total = 0;
  for (const file of files) {
    if (!file.isDir && Number.isFinite(file.size) && file.size > 0) {
      total += file.size;
    }
  }
  return total;
}

export function stageShelfFiles(
  existing: readonly IslandDropFile[],
  incoming: readonly IslandDropFile[],
): { files: IslandDropFile[]; error: string | null } {
  const next = [...existing];
  const seen = new Set(existing.map((f) => f.path));
  let bytes = totalShelfBytes(existing);
  let error: string | null = null;

  for (const file of incoming) {
    const trimmedPath = file.path.trim();
    if (!trimmedPath) continue;
    const name = (file.name || baseName(trimmedPath)).trim();
    if (SKIP_NAMES.has(name.toLowerCase())) continue;
    if (seen.has(trimmedPath)) continue;

    if (next.length >= ISLAND_MAX_SHELF_FILES) {
      error = `You can stage up to ${ISLAND_MAX_SHELF_FILES} files at once.`;
      break;
    }

    const fileBytes = !file.isDir && file.size > 0 ? file.size : 0;
    if (bytes + fileBytes > ISLAND_MAX_SHELF_BYTES) {
      error = `These files exceed the ${formatByteSize(ISLAND_MAX_SHELF_BYTES)} limit for Agent Island attachments.`;
      break;
    }

    seen.add(trimmedPath);
    bytes += fileBytes;
    next.push({
      path: trimmedPath,
      name: name || "attachment",
      size: fileBytes,
      isDir: Boolean(file.isDir),
    });
  }

  return { files: next, error };
}

export function checkAttachmentBytesLimit(
  existingBytes: number,
  incomingFiles: readonly { size: number; isDir?: boolean }[],
): string | null {
  let total = existingBytes;
  for (const file of incomingFiles) {
    if (file.isDir) continue;
    if (Number.isFinite(file.size) && file.size > 0) {
      total += file.size;
    }
  }
  if (total > ISLAND_MAX_SHELF_BYTES) {
    return `Attachments exceed the ${formatByteSize(ISLAND_MAX_SHELF_BYTES)} limit (${formatByteSize(total)}).`;
  }
  return null;
}
