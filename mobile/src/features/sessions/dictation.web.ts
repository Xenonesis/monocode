export function dictationLocale(): string {
  if (typeof navigator !== "undefined" && navigator.language) {
    return navigator.language;
  }
  return "en-US";
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export function canWebRecordAudio(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof MediaRecorder !== "undefined"
  );
}

export function isAppleDictationAvailable(): boolean {
  return false;
}

export function androidSpeechNative(): null {
  return null;
}

export function androidSpeechEmitter(): null {
  return null;
}

export async function isAndroidSpeechAvailable(): Promise<boolean> {
  return false;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return typeof btoa === "function" ? btoa(binary) : "";
}

export type DictationCapabilityOptions = {
  whisperConfigured?: boolean;
};

export function canDictate(options?: DictationCapabilityOptions): boolean {
  return (
    getSpeechRecognitionCtor() !== null ||
    (Boolean(options?.whisperConfigured) && canWebRecordAudio())
  );
}

export function createWebSpeechRecognizer(): SpeechRecognitionLike | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;
  const recognition = new Ctor();
  recognition.lang = dictationLocale();
  recognition.interimResults = true;
  recognition.continuous = true;
  return recognition;
}

export async function prepareDictation(): Promise<void> {
  if (!canDictate()) {
    throw new Error("Voice dictation is not supported in this browser.");
  }
}

export async function transcribe(_audio: ArrayBuffer): Promise<string> {
  throw new Error("Raw buffer transcription is only available on Apple devices.");
}

export function meterLevel(db: number | undefined): number {
  if (db === undefined || !Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db + 60) / 60));
}

export function formatElapsed(millis: number): string {
  const totalSeconds = Math.max(0, Math.floor(millis / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
}

export function insertDictation(
  text: string,
  words: string,
  selection: { start: number; end: number },
): { text: string; cursor: number } {
  const clean = words.trim();
  if (!clean) return { text, cursor: selection.end };
  const start = Math.max(0, Math.min(selection.start, text.length));
  const end = Math.max(start, Math.min(selection.end, text.length));
  const before = text.slice(0, start);
  const after = text.slice(end);
  const leadingSpace = before.length > 0 && !/\s$/.test(before) ? " " : "";
  const trailingSpace = after.length > 0 && !/^\s/.test(after) ? " " : "";
  const inserted = `${leadingSpace}${clean}${trailingSpace}`;
  return {
    text: `${before}${inserted}${after}`,
    cursor: before.length + leadingSpace.length + clean.length,
  };
}
