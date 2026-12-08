// @vitest-environment happy-dom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVoiceDictation } from "./useVoiceDictation";

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  if (root) {
    act(() => {
      root!.unmount();
    });
  }
  root = null;
  container?.remove();
  container = null;
  delete window.SpeechRecognition;
  delete window.webkitSpeechRecognition;
});

describe("useVoiceDictation", () => {
  it("inserts speech transcript at caret and restores draft on cancel", () => {
    let latestRec: {
      onresult: ((e: unknown) => void) | null;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      abort: ReturnType<typeof vi.fn>;
    } | null = null;

    class MockSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((e: unknown) => void) | null = null;
      onerror = null;
      onend = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        latestRec = this;
      }
    }
    window.SpeechRecognition = MockSpeechRecognition as never;

    let text = "Hello world";
    let caret = 5;
    let controls: ReturnType<typeof useVoiceDictation> | null = null;

    function Harness() {
      controls = useVoiceDictation({
        getText: () => text,
        getSelection: () => ({ start: caret, end: caret }),
        setText: (next, nextCaret) => {
          text = next;
          caret = nextCaret;
        },
      });
      return null;
    }

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(createElement(Harness));
    });

    act(() => {
      controls!.start();
    });
    expect(latestRec?.start).toHaveBeenCalledTimes(1);

    act(() => {
      latestRec!.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, length: 1, 0: { transcript: "PulseCode" } }],
      });
    });

    expect(text).toBe("Hello PulseCode world");
    expect(caret).toBe("Hello PulseCode".length);

    act(() => {
      controls!.stop("cancel");
    });

    expect(latestRec?.abort).toHaveBeenCalledTimes(1);
    expect(text).toBe("Hello world");
    expect(caret).toBe(5);
  });
});
