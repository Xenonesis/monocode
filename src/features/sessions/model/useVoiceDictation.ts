import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import type { VoicePillStopReason } from "../../../shared/ui/VoicePill";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

type NativeVoiceEvent =
  | { type: "ready" }
  | { type: "interim"; text: string }
  | { type: "final"; text: string }
  | { type: "error"; message: string }
  | { type: "stopped" };

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

export interface UseVoiceDictationOptions {
  /** Returns the current full draft text. */
  getText: () => string;
  /** Returns the current caret/selection range in the textarea. */
  getSelection: () => { start: number; end: number };
  /** Replaces the entire draft text and places the caret at `caret`. */
  setText: (nextText: string, caret: number) => void;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

function joinSegments(
  prefix: string,
  spoken: string,
  suffix: string,
): {
  text: string;
  caret: number;
} {
  const trimmedSpoken = spoken.trim();
  if (!trimmedSpoken) {
    return { text: prefix + suffix, caret: prefix.length };
  }
  const needsLeadingSpace =
    prefix.length > 0 && !/\s$/.test(prefix) && !/^[,.;:!?)]/.test(trimmedSpoken);
  const needsTrailingSpace = suffix.length > 0 && !/^\s/.test(suffix);
  const head = prefix + (needsLeadingSpace ? " " : "") + trimmedSpoken;
  return {
    text: head + (needsTrailingSpace ? " " : "") + suffix,
    caret: head.length,
  };
}

export function useVoiceDictation({
  getText,
  getSelection,
  setText,
}: UseVoiceDictationOptions) {
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const nativeUnlistenRef = useRef<UnlistenFn | null>(null);
  const nativeActiveRef = useRef(false);
  const snapshotRef = useRef<{
    prefix: string;
    suffix: string;
    originalText: string;
    originalCaret: number;
    finalText: string;
  } | null>(null);
  const activeRef = useRef(false);

  const stopWebRecognizer = useCallback((abort: boolean) => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (!rec) return;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (abort) rec.abort();
      else rec.stop();
    } catch {
      // ignore
    }
  }, []);

  const stopNativeRecognizer = useCallback(() => {
    const unlisten = nativeUnlistenRef.current;
    nativeUnlistenRef.current = null;
    if (unlisten) {
      try {
        unlisten();
      } catch {
        // ignore
      }
    }
    if (nativeActiveRef.current) {
      nativeActiveRef.current = false;
      if (isTauri()) {
        void invoke("voice_dictation_stop").catch(() => {});
      }
    }
  }, []);

  const startNativeRecognizer = useCallback(
    async (lang: string) => {
      if (!isTauri() || !activeRef.current) return;
      stopNativeRecognizer();
      nativeActiveRef.current = true;
      try {
        const unlisten = await listen<NativeVoiceEvent>(
          "voice-dictation:event",
          (ev) => {
            const snap = snapshotRef.current;
            if (!snap || !activeRef.current) return;
            const payload = ev.payload;
            if (!payload) return;
            if (payload.type === "interim") {
              const combined = [snap.finalText, payload.text.trim()]
                .filter(Boolean)
                .join(" ");
              const next = joinSegments(snap.prefix, combined, snap.suffix);
              setText(next.text, next.caret);
            } else if (payload.type === "final") {
              const chunk = payload.text.trim();
              if (chunk) {
                snap.finalText = [snap.finalText, chunk]
                  .filter(Boolean)
                  .join(" ");
                const next = joinSegments(
                  snap.prefix,
                  snap.finalText,
                  snap.suffix,
                );
                setText(next.text, next.caret);
              }
            } else if (payload.type === "error") {
              setError(payload.message || "Native speech recognition failed.");
            }
          },
        );
        if (!activeRef.current) {
          unlisten();
          return;
        }
        nativeUnlistenRef.current = unlisten;
        await invoke("voice_dictation_start", { lang });
      } catch (err) {
        nativeActiveRef.current = false;
        setError(
          err instanceof Error
            ? err.message
            : "Could not start speech dictation.",
        );
      }
    },
    [setText, stopNativeRecognizer],
  );

  const start = useCallback(() => {
    setError(null);
    activeRef.current = true;
    const text = getText();
    const { start: selStart, end: selEnd } = getSelection();
    const safeStart = Math.max(0, Math.min(selStart, text.length));
    const safeEnd = Math.max(safeStart, Math.min(selEnd, text.length));

    snapshotRef.current = {
      prefix: text.slice(0, safeStart),
      suffix: text.slice(safeEnd),
      originalText: text,
      originalCaret: safeEnd,
      finalText: "",
    };

    const lang =
      typeof navigator !== "undefined" && navigator.language
        ? navigator.language
        : "en-US";

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      if (isTauri()) {
        void startNativeRecognizer(lang);
      } else {
        setError("Speech recognition is not supported in this environment.");
      }
      return;
    }

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = lang;

      rec.onresult = (event) => {
        const snap = snapshotRef.current;
        if (!snap || !activeRef.current) return;
        let finalPart = "";
        let interimPart = "";
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result?.[0]?.transcript ?? "";
          if (!transcript) continue;
          if (result.isFinal) finalPart += `${transcript} `;
          else interimPart += transcript;
        }
        snap.finalText = finalPart.trim();
        const combined = [snap.finalText, interimPart.trim()]
          .filter(Boolean)
          .join(" ");
        const next = joinSegments(snap.prefix, combined, snap.suffix);
        setText(next.text, next.caret);
      };

      rec.onerror = (event) => {
        if (
          (event.error === "service-not-allowed" || event.error === "network") &&
          isTauri()
        ) {
          stopWebRecognizer(true);
          void startNativeRecognizer(lang);
          return;
        }
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setError("Microphone permission denied.");
        } else if (event.error !== "aborted" && event.error !== "no-speech") {
          setError(`Voice input error: ${event.error}`);
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      if (isTauri()) {
        void startNativeRecognizer(lang);
      } else {
        setError("Could not start speech recognition.");
      }
    }
  }, [getSelection, getText, setText, startNativeRecognizer, stopWebRecognizer]);

  const stop = useCallback(
    (reason: VoicePillStopReason) => {
      activeRef.current = false;
      const snap = snapshotRef.current;
      snapshotRef.current = null;
      const cancelled = reason === "cancel" || reason === "escape";
      stopWebRecognizer(cancelled);
      stopNativeRecognizer();

      if (reason === "mic-denied") {
        setError("Microphone access denied or unavailable.");
      }

      if (cancelled && snap) {
        setText(snap.originalText, snap.originalCaret);
      }
    },
    [setText, stopNativeRecognizer, stopWebRecognizer],
  );

  useEffect(() => {
    return () => {
      activeRef.current = false;
      stopWebRecognizer(true);
      stopNativeRecognizer();
    };
  }, [stopNativeRecognizer, stopWebRecognizer]);

  return {
    start,
    stop,
    error,
    clearError: useCallback(() => setError(null), []),
  };
}
