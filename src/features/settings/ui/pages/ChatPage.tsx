import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { HarnessIcon } from "../../../sessions/ui/HarnessIcon";
import { loadTranscriptLayout, loadTranscriptAnchor, saveTranscriptLayout, saveTranscriptAnchor, TRANSCRIPT_ANCHOR_CHANGE_EVENT } from "../../model/appearance";
import type { TranscriptLayout } from "../../model/appearance";
import { getHarnessAvailabilitySnapshot, isHarnessAvailable, subscribeHarnessAvailability } from "../../../../integrations/harness/core/availability";
import { defaultModelId, getModelSnapshot, modelsFor, subscribeModels } from "../../../sessions/model/models";
import { HARNESS_TITLE } from "../../../sessions/model/session";
import type { HarnessId } from "../../../sessions/model/session";
import { saveComposerAutocorrect, savePacedReveal, usePacedReveal, useComposerAutocorrect } from "../../model/displayPrefs";
import { BTW_HARNESSES } from "../../../sessions/model/btw";
import { savePromptOptimizerCustomTarget, savePromptOptimizerEnabled, savePromptOptimizerModelMode, usePromptOptimizerCustomTarget, usePromptOptimizerEnabled, usePromptOptimizerModelMode } from "../../../sessions/model/promptOptimizerPrefs";
import type { PromptOptimizerModelMode } from "../../../sessions/model/promptOptimizerPrefs";
import { loadComposerRunner, loadDiffViewer, loadFollowUpBehavior, loadFormatOnSave, loadLspAutoFix, loadTabNextEdit, loadGridArcadeEnabled, loadModelControls, saveComposerRunner, saveDiffViewer, saveFollowUpBehavior, saveFormatOnSave, saveLspAutoFix, saveTabNextEdit, saveGridArcadeEnabled, saveModelControls, loadVoiceDictation, loadVoiceEngine, loadVoiceLanguage, loadVoiceWhisperApiKey, loadVoiceWhisperEndpoint, loadVoiceWhisperModel, saveVoiceDictation, saveVoiceEngine, saveVoiceLanguage, saveVoiceWhisperApiKey, saveVoiceWhisperEndpoint, saveVoiceWhisperModel, subscribeVoiceDictation } from "../../model/settings";
import type { VoiceEngine, DiffViewer, FollowUpBehavior, ModelControls } from "../../model/settings";
import { Group, Row, Segmented, Select, Toggle } from "../SettingsPrimitives";

export function ChatPage() {
  const pacedReveal = usePacedReveal();
  const [transcriptLayout, setTranscriptLayout] =
    useState<TranscriptLayout>(loadTranscriptLayout);
  const [transcriptAnchor, setTranscriptAnchor] =
    useState(loadTranscriptAnchor);
  const [followUpBehavior, setFollowUpBehavior] =
    useState<FollowUpBehavior>(loadFollowUpBehavior);
  const [modelControls, setModelControls] =
    useState<ModelControls>(loadModelControls);
  const [diffViewer, setDiffViewer] = useState<DiffViewer>(loadDiffViewer);
  const [formatOnSave, setFormatOnSave] = useState(loadFormatOnSave);
  const [lspAutoFix, setLspAutoFix] = useState(loadLspAutoFix);
  const [tabNextEdit, setTabNextEdit] = useState(loadTabNextEdit);
  const [composerRunner, setComposerRunner] = useState(loadComposerRunner);
  const voiceDictation = useSyncExternalStore(
    subscribeVoiceDictation,
    loadVoiceDictation,
  );
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngine>(loadVoiceEngine);
  const [voiceLanguage, setVoiceLanguage] = useState(loadVoiceLanguage);
  const [voiceWhisperEndpoint, setVoiceWhisperEndpoint] = useState(
    loadVoiceWhisperEndpoint,
  );
  const [voiceWhisperModel, setVoiceWhisperModel] = useState(
    loadVoiceWhisperModel,
  );
  const [voiceWhisperApiKey, setVoiceWhisperApiKey] = useState(
    loadVoiceWhisperApiKey,
  );
  const composerAutocorrect = useComposerAutocorrect();
  const promptOptimizerEnabled = usePromptOptimizerEnabled();
  const promptOptimizerModelMode = usePromptOptimizerModelMode();
  const promptOptimizerCustomTarget = usePromptOptimizerCustomTarget();
  const availability = useSyncExternalStore(
    subscribeHarnessAvailability,
    getHarnessAvailabilitySnapshot,
  );
  const modelsSnap = useSyncExternalStore(subscribeModels, getModelSnapshot);
  const availableOptimizerHarnesses = useMemo(() => {
    void availability;
    const installed = BTW_HARNESSES.filter((id) => isHarnessAvailable(id));
    return installed.length > 0 ? installed : BTW_HARNESSES;
  }, [availability]);
  const selectedOptimizerHarness = useMemo(() => {
    if (
      promptOptimizerCustomTarget &&
      BTW_HARNESSES.includes(promptOptimizerCustomTarget.harness)
    ) {
      return promptOptimizerCustomTarget.harness;
    }
    return availableOptimizerHarnesses[0] ?? "claude";
  }, [availableOptimizerHarnesses, promptOptimizerCustomTarget]);
  const optimizerModelsForHarness = useMemo(() => {
    void modelsSnap;
    return modelsFor(selectedOptimizerHarness);
  }, [modelsSnap, selectedOptimizerHarness]);
  const selectedOptimizerModel = useMemo(() => {
    if (
      promptOptimizerCustomTarget &&
      promptOptimizerCustomTarget.harness === selectedOptimizerHarness &&
      promptOptimizerCustomTarget.model
    ) {
      return promptOptimizerCustomTarget.model;
    }
    return (
      optimizerModelsForHarness[0]?.id ??
      defaultModelId(selectedOptimizerHarness)
    );
  }, [
    optimizerModelsForHarness,
    promptOptimizerCustomTarget,
    selectedOptimizerHarness,
  ]);
  const [gridArcadeEnabled, setGridArcadeEnabled] = useState(
    loadGridArcadeEnabled,
  );

  useEffect(() => {
    const onAnchor = (event: Event) => {
      setTranscriptAnchor((event as CustomEvent<boolean>).detail === true);
    };
    window.addEventListener(TRANSCRIPT_ANCHOR_CHANGE_EVENT, onAnchor);
    return () => {
      window.removeEventListener(TRANSCRIPT_ANCHOR_CHANGE_EVENT, onAnchor);
    };
  }, []);

  const onTranscriptLayout = (next: TranscriptLayout) => {
    saveTranscriptLayout(next);
    setTranscriptLayout(next);
  };

  const onTranscriptAnchor = (next: boolean) => {
    saveTranscriptAnchor(next);
    setTranscriptAnchor(next);
  };

  const onFollowUpBehavior = (next: FollowUpBehavior) => {
    saveFollowUpBehavior(next);
    setFollowUpBehavior(next);
  };

  const onModelControls = (next: ModelControls) => {
    saveModelControls(next);
    setModelControls(next);
  };

  const onDiffViewer = (next: DiffViewer) => {
    saveDiffViewer(next);
    setDiffViewer(next);
  };

  const onFormatOnSave = (next: boolean) => {
    saveFormatOnSave(next);
    setFormatOnSave(next);
  };

  const onLspAutoFix = (next: boolean) => {
    saveLspAutoFix(next);
    setLspAutoFix(next);
  };

  const onTabNextEdit = (next: boolean) => {
    setTabNextEdit(saveTabNextEdit(next));
  };

  const onComposerRunner = (next: boolean) => {
    saveComposerRunner(next);
    setComposerRunner(next);
  };

  const onGridArcadeEnabled = (next: boolean) => {
    saveGridArcadeEnabled(next);
    setGridArcadeEnabled(next);
  };

  return (
    <>
      <Group
        title="Transcript"
        description="How a conversation reads as it grows."
      >
        <Row
          id="transcript-layout"
          label="Transcript layout"
          description="Full width keeps user prompts as a spanning card. Chat aligns them to the right with a max width, like a messaging app."
        >
          <Segmented
            label="Transcript layout"
            value={transcriptLayout}
            options={[
              { value: "full", label: "Full width" },
              { value: "chat", label: "Chat" },
            ]}
            onChange={onTranscriptLayout}
          />
        </Row>
        <Row
          id="anchor-prompts"
          label="Anchor prompts to top"
          description="When you send, the new prompt sits at the top of the transcript and the reply grows into the space below. Turn this off to keep the classic layout, with the latest message resting on the composer."
        >
          <Toggle
            label="Anchor prompts to top"
            on={transcriptAnchor}
            onChange={onTranscriptAnchor}
          />
        </Row>
        <Row
          id="paced-reveal"
          label="Smooth text reveal"
          description="Reveal incoming bursts gradually. Turn this off to show received text immediately. This changes presentation timing, not processing speed."
        >
          <Toggle
            label="Smooth text reveal"
            on={pacedReveal}
            onChange={savePacedReveal}
          />
        </Row>
      </Group>

      <Group
        title="Composer"
        description="What the composer does with what you type."
      >
        <Row
          id="follow-up"
          label="Follow-up behavior"
          description="Queue follow-ups until the active turn finishes, or steer the active turn immediately."
        >
          <Segmented
            label="Follow-up behavior"
            value={followUpBehavior}
            options={[
              { value: "queue", label: "Queue" },
              { value: "steer", label: "Steer" },
            ]}
            onChange={onFollowUpBehavior}
          />
        </Row>
        <Row
          id="model-controls"
          label="Model controls"
          description="Show model options beside the picker instead of inside the model menu."
        >
          <Segmented
            label="Model controls"
            value={modelControls}
            options={[
              { value: "menu", label: "Menu" },
              { value: "beside", label: "Beside" },
            ]}
            onChange={onModelControls}
          />
        </Row>
        <Row
          id="composer-autocorrect"
          label="Autocorrect"
          description="Spell check and autocorrect prompts in session and pulse composers. Turn this off to keep the text exactly as typed."
        >
          <Toggle
            label="Autocorrect"
            on={composerAutocorrect}
            onChange={saveComposerAutocorrect}
          />
        </Row>
        <Row
          id="composer-prompt-optimizer"
          label="Prompt optimizer"
          description="Show the sparkle optimize button in the composer to rewrite rough drafts into crisp, codebase-aware prompts. Alt+click or right-click it to run with the session's current model."
        >
          <Toggle
            label="Prompt optimizer"
            on={promptOptimizerEnabled}
            onChange={savePromptOptimizerEnabled}
          />
        </Row>
        <Row
          id="composer-prompt-optimizer-model"
          label="Prompt optimizer model"
          description="Smart fast uses a low-latency model (and falls back to the current model if needed). Current model runs optimization with the active session model at minimal thinking."
        >
          <Segmented
            label="Prompt optimizer model"
            value={promptOptimizerModelMode}
            options={[
              { value: "smart", label: "Smart fast" },
              { value: "current", label: "Current model" },
              { value: "custom", label: "Custom" },
            ]}
            onChange={(next: PromptOptimizerModelMode) => {
              savePromptOptimizerModelMode(next);
              if (next === "custom" && !promptOptimizerCustomTarget) {
                const harness = availableOptimizerHarnesses[0] ?? "claude";
                const model = modelsFor(harness)[0]?.id ?? defaultModelId(harness);
                savePromptOptimizerCustomTarget({ harness, model });
              }
            }}
          />
        </Row>
        {promptOptimizerModelMode === "custom" ? (
          <Row
            label="Pinned optimizer model"
            description="Choose which installed provider and model runs prompt optimization when Custom is selected."
          >
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Select
                label="Prompt optimizer provider"
                value={selectedOptimizerHarness}
                options={availableOptimizerHarnesses.map((id) => ({
                  value: id,
                  label: HARNESS_TITLE[id],
                  icon: <HarnessIcon harness={id} className="size-3.5" />,
                }))}
                onChange={(nextHarness) => {
                  const harness = nextHarness as HarnessId;
                  const model =
                    modelsFor(harness)[0]?.id ?? defaultModelId(harness);
                  savePromptOptimizerCustomTarget({ harness, model });
                }}
              />
              <Select
                label="Prompt optimizer target model"
                value={selectedOptimizerModel}
                options={
                  optimizerModelsForHarness.length > 0
                    ? optimizerModelsForHarness.map((item) => ({
                        value: item.id,
                        label: item.name || item.id,
                      }))
                    : [
                        {
                          value: selectedOptimizerModel,
                          label: selectedOptimizerModel,
                        },
                      ]
                }
                onChange={(nextModel) => {
                  savePromptOptimizerCustomTarget({
                    harness: selectedOptimizerHarness,
                    model: nextModel,
                  });
                }}
              />
            </div>
          </Row>
        ) : null}
        <Row
          id="composer-voice-dictation"
          label="Voice dictation"
          description="Show the microphone button in the composer to dictate prompts with your voice. Turn this off to hide it."
        >
          <Toggle
            label="Voice dictation"
            on={voiceDictation}
            onChange={saveVoiceDictation}
          />
        </Row>
        {voiceDictation ? (
          <>
            <Row
              id="composer-voice-engine"
              label="Voice engine"
              description="Auto streams live text using Windows or browser speech recognition (and falls back to Whisper if configured). Whisper records your clip and transcribes via Groq, OpenAI, or local whisper.cpp."
            >
              <Segmented
                label="Voice engine"
                value={voiceEngine}
                options={[
                  { value: "auto", label: "Auto" },
                  { value: "whisper", label: "Whisper" },
                ]}
                onChange={(next) => {
                  setVoiceEngine(next);
                  saveVoiceEngine(next);
                }}
              />
            </Row>
            <Row
              id="composer-voice-language"
              label="Speech language"
              description="Preferred language for live speech recognition and Whisper transcription."
            >
              <Select
                label="Speech language"
                value={voiceLanguage}
                options={[
                  { value: "en-US", label: "English (US)" },
                  { value: "en-IN", label: "English (India)" },
                  { value: "hi-IN", label: "Hindi / Hinglish (hi-IN)" },
                  { value: "auto", label: "System default" },
                ]}
                onChange={(next) => {
                  setVoiceLanguage(next);
                  saveVoiceLanguage(next);
                }}
              />
            </Row>
            {voiceEngine === "whisper" || voiceEngine === "auto" ? (
              <>
                <Row
                  label="Whisper endpoint"
                  description="OpenAI-compatible transcription URL (Groq, OpenAI, or local whisper.cpp server)."
                >
                  <input
                    type="url"
                    aria-label="Whisper endpoint"
                    value={voiceWhisperEndpoint}
                    onChange={(event) => {
                      setVoiceWhisperEndpoint(event.target.value);
                      saveVoiceWhisperEndpoint(event.target.value);
                    }}
                    placeholder="https://api.groq.com/openai/v1/audio/transcriptions"
                    spellCheck={false}
                    className="w-72 max-w-full rounded-md border border-content/12 bg-background-base/70 px-2.5 py-1.5 text-[12px] text-content outline-none focus:border-accent"
                  />
                </Row>
                <Row
                  label="Whisper model"
                  description="Model identifier sent with transcription requests (for example whisper-large-v3-turbo or whisper-1)."
                >
                  <input
                    type="text"
                    aria-label="Whisper model"
                    value={voiceWhisperModel}
                    onChange={(event) => {
                      setVoiceWhisperModel(event.target.value);
                      saveVoiceWhisperModel(event.target.value);
                    }}
                    placeholder="whisper-large-v3-turbo"
                    spellCheck={false}
                    className="w-56 max-w-full rounded-md border border-content/12 bg-background-base/70 px-2.5 py-1.5 text-[12px] text-content outline-none focus:border-accent"
                  />
                </Row>
                <Row
                  label="Whisper API key"
                  description="Bearer token for Groq or OpenAI Whisper. Leave blank for local loopback servers."
                >
                  <input
                    type="password"
                    aria-label="Whisper API key"
                    value={voiceWhisperApiKey}
                    onChange={(event) => {
                      setVoiceWhisperApiKey(event.target.value);
                      saveVoiceWhisperApiKey(event.target.value);
                    }}
                    placeholder="gsk_... or sk-..."
                    autoComplete="off"
                    className="w-56 max-w-full rounded-md border border-content/12 bg-background-base/70 px-2.5 py-1.5 text-[12px] text-content outline-none focus:border-accent"
                  />
                </Row>
              </>
            ) : null}
          </>
        ) : null}
      </Group>

      <Group
        title="Editor"
        description="What happens when you save a file in the workspace editor."
      >
        <Row
          id="format-on-save"
          label="Format on save"
          description="Run Prettier on supported files before writing. Off keeps the text you typed, including quote style."
        >
          <Toggle
            label="Format on save"
            on={formatOnSave}
            onChange={onFormatOnSave}
          />
        </Row>
        <Row
          id="lsp-auto-fix"
          label="Auto-fix LSP & compiler errors after agent edits"
          description="Automatically run type-checker and language server diagnostics after an agent turn edits files, and ask the agent to fix reported errors (up to 2 passes)."
        >
          <Toggle
            label="Auto-fix LSP & compiler errors after agent edits"
            on={lspAutoFix}
            onChange={onLspAutoFix}
          />
        </Row>
        <Row
          id="tab-next-edit"
          label="Tab Next-Edit inline suggestions"
          description="Show muted inline ghost-text completions in the code editor after pausing typing (press Tab to accept, Esc to dismiss, or Alt+\\ to trigger)."
        >
          <Toggle
            label="Tab Next-Edit inline suggestions"
            on={tabNextEdit}
            onChange={onTabNextEdit}
          />
        </Row>
      </Group>

      <Group
        title="Code review"
        description="Where a turn's changes open when you go to read them."
      >
        <Row
          id="diff-view"
          label="Diff view"
          description="Editor keeps working-tree changes in the file. Unified stacks every changed file in one review, with sticky headers and collapsed unchanged lines."
        >
          <Segmented
            label="Diff view"
            value={diffViewer}
            options={[
              { value: "editor", label: "Editor" },
              { value: "unified", label: "Unified" },
            ]}
            onChange={onDiffViewer}
          />
        </Row>
      </Group>

      <Group
        title="Extras"
        description="Idle animation, and nothing else. Turn both off for a still workspace."
      >
        <Row
          id="composer-mascot"
          label="Composer mascot"
          description="When a turn is running, the project mascot runs along the composer, bonks the scroll-to-latest button the first time, then jumps it, and sometimes grabs a coin."
        >
          <Toggle
            label="Composer mascot"
            on={composerRunner}
            onChange={onComposerRunner}
          />
        </Row>
        <Row
          id="empty-session-games"
          label="Empty session games"
          description="Pac-man and snake idle on the empty-session grid. Hover the band to take control of whichever is on screen. Turn this off to keep the pane still."
        >
          <Toggle
            label="Empty session games"
            on={gridArcadeEnabled}
            onChange={onGridArcadeEnabled}
          />
        </Row>
      </Group>
    </>
  );
}
