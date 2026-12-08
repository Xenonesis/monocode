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

function joinSegments(prefix: string, spoken: string, suffix: string): {
  text: string;
  caret: number;
} {
  const trimmedSpoken = spoken.trim();
  if (!trimmedSpoken) {
    return { text: prefix + suffix, caret: prefix.length };
  }
  const needsLeadingSpace =
    prefix.length > 0 && !/\s$/.test(prefix) && !/^[,.;:!?)]/.test(trimmedSpoken);
  const needsTrailingSpace =
    suffix.length > 0 && !/^\s/.test(suffix);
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
  const snapshotRef = useRef<{
    prefix: string;
    suffix: string;
    originalText: string;
    originalCaret: number;
    finalText: string;
  } | null>(null);
  const activeRef = useRef(false);

  const stopRecognizer = useCallback((abort: boolean) => {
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

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang =
        typeof navigator !== "undefined" && navigator.language
          ? navigator.language
          : "en-US";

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
      // Waveform & timer still work gracefully even if SpeechRecognition throws.
    }
  }, [getSelection, getText, setText]);

  const stop = useCallback(
    (reason: VoicePillStopReason) => {
      activeRef.current = false;
      const snap = snapshotRef.current;
      snapshotRef.current = null;
      const cancelled = reason === "cancel" || reason === "escape";
      stopRecognizer(cancelled);

      if (reason === "mic-denied") {
        setError("Microphone access denied or unavailable.");
      }

      if (cancelled && snap) {
        setText(snap.originalText, snap.originalCaret);
      }
    },
    [setText, stopRecognizer],
  );

  useEffect(() => {
    return () => {
      activeRef.current = false;
      stopRecognizer(true);
    };
  }, [stopRecognizer]);

  return {
    start,
    stop,
    error,
    clearError: useCallback(() => setError(null), []),
  };
}
