import { ArrowUp, ChevronRight, CircleDashed, Trash2 } from "../../../../shared/ui/icons";
import { useLayoutEffect, useRef, useState } from "react";
import { AttachmentChip } from "../AttachmentChip";
import { PulsecodeSparkles } from "../MonocodeSparkles";
import { OrchestratorConstellation } from "../OrchestratorConstellation";
import { PlanStepsBurst } from "../PlanStepsBurst";
import { SecondOpinionCard } from "../SecondOpinionCard";
import { NoteMiniCard } from "../../../notes/ui/NoteMiniCard";
import type { MessageDelivery } from "../../../pulses/model/monoMessaging";
import { visibleUserPrompt } from "../../../orchestration/model/orchestration";
import type { Block } from "../../model/session";
import type { TranscriptLayout } from "../../../settings/model/appearance";
import { isEmojiOnlyMessage } from "../../model/emojiMessage";
import { attachmentPreviewSrc } from "../../model/attachments";
import { parseUserMessageLink } from "../../model/linkPreview";
import { UserLinkPreview } from "../UserLinkPreview";
import { isOperatorUserTurn, operatorUserPrompt } from "../../model/operatorCommand";
import { isUiUserTurn, uiUserPrompt } from "../../../openui/openuiCommand";
import { CopyTurnButton, EditLastTurnButton, PulseAgentReactionBadge, SaveNoteButton, formatClockTime } from "./TurnPrimitives";

export function UserMessageBlock({
  block,
  layout,
  bubbleTail = false,
  compactFollowUp = false,
  stackedOnPrevious = false,
  delivery,
  onRetryMessage,
  visible,
  stickyIndex,
  onEdit,
  editing = false,
  cwd,
  onSaveNote,
  onSendDraft,
  onRemoveDraft,
}: {
  block: Block;
  layout: TranscriptLayout;
  bubbleTail?: boolean;
  compactFollowUp?: boolean;
  stackedOnPrevious?: boolean;
  delivery?: MessageDelivery;
  onRetryMessage?: (blockId: string) => void;
  visible: boolean;
  stickyIndex: number;
  onEdit?: () => void;
  editing?: boolean;
  cwd?: string;
  onSaveNote?: (text: string) => void | Promise<void>;
  onSendDraft?: (block: Block) => boolean | void;
  onRemoveDraft?: (block: Block) => boolean | void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const [singleLine, setSingleLine] = useState(false);
  // Only a reaction that arrives while the chat is open pops in.
  const [reactionAtMount] = useState(block.monoReaction);
  const textRef = useRef<HTMLElement>(null);
  const card = block.secondOpinion;
  const note = block.noteCard;
  const pulsecode = isOperatorUserTurn(block);
  const uiTurn = isUiUserTurn(block);
  const rawPrompt = pulsecode
    ? operatorUserPrompt(block)
    : uiTurn
      ? uiUserPrompt(block)
      : block.text;
  const text =
    card && card.kind !== "handoff"
      ? ""
      : visibleUserPrompt(rawPrompt);
  const messageLink = text ? parseUserMessageLink(text) : null;
  const displayText = messageLink
    ? `${messageLink.beforeText}${messageLink.afterText}`
    : text;
  const chat = layout === "chat";
  const messageAt = block.sentAt ?? block.startedAt;
  const chatSpacing = compactFollowUp
    ? "pt-1 pb-0"
    : bubbleTail && (block.sentAt != null || stackedOnPrevious)
      ? "pt-1 pb-5"
      : "pt-1.5 pb-5";
  // A Mono's chat shows sent images above the bubble, like photos in a
  // messaging app; only other files stay inside it.
  const photos =
    bubbleTail && chat && !block.draft
      ? (block.attachments ?? []).filter(
          (file) => file.kind === "image" && attachmentPreviewSrc(file),
        )
      : [];
  const bubbleAttachments = photos.length
    ? block.attachments!.filter((file) => !photos.includes(file))
    : block.attachments;
  const textOnly =
    Boolean(text) &&
    !block.draft &&
    !bubbleAttachments?.length &&
    !card &&
    !note &&
    !block.ciContext;
  // Images sent on their own need no bubble beneath them.
  const bubbleEmpty =
    photos.length > 0 &&
    !text &&
    !bubbleAttachments?.length &&
    !card &&
    !note &&
    !block.ciContext;

  // Only the chat layout rounds a single line; the document layout always uses
  // the square corners, so it never needs the measurement at all.
  const roundsSingleLine = chat && textOnly;

  useLayoutEffect(() => {
    if (!visible) return;
    const el = textRef.current;
    if (!el || !text) {
      setOverflows(false);
      setSingleLine(false);
      return;
    }

    // Every user message carries one of these observers, so the callback runs
    // once per message whenever the transcript reflows. `getComputedStyle`
    // forces a style recalculation on each call and the line height only moves
    // with the font or the UI scale — never with a resize — so it is resolved
    // once here rather than on every delivery.
    let lineHeight = 0;
    const measure = () => {
      // Reading a descendant's size makes the browser lay out an otherwise
      // skipped historical turn. Leave it skipped until it comes into view.
      if (
        !el.isConnected ||
        (el.checkVisibility &&
          !el.checkVisibility({ contentVisibilityAuto: true }))
      )
        return;
      if (!expanded) {
        setOverflows(el.scrollHeight > el.clientHeight + 1);
      }
      if (!roundsSingleLine) {
        setSingleLine(false);
        return;
      }
      // Pooled or offscreen turns can measure as zero before they are laid out.
      if (el.clientWidth === 0) {
        setSingleLine(false);
        return;
      }
      if (!lineHeight) {
        lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
      }
      setSingleLine(
        Number.isFinite(lineHeight) && el.scrollHeight <= lineHeight + 1,
      );
    };

    const turn = el.closest(".transcript-turn");
    const onVisible = (event: Event) => {
      if (!(event as ContentVisibilityAutoStateChangeEvent).skipped) measure();
    };
    turn?.addEventListener("contentvisibilityautostatechange", onVisible);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      turn?.removeEventListener("contentvisibilityautostatechange", onVisible);
    };
  }, [text, roundsSingleLine, expanded, visible]);

  const toggle = () => {
    if (overflows) setExpanded((value) => !value);
  };

  const deliveryControl =
    delivery && delivery.status !== "pending" ? (
      <div className="flex max-w-full items-center gap-2 px-3 pt-1 font-sans text-xs text-content/50">
        <span role={delivery.error ? "alert" : "status"}>
          {delivery.error ? `Not sent · ${delivery.error}` : "Not sent"}
        </span>
        {onRetryMessage ? (
          <button
            type="button"
            onClick={() => onRetryMessage(block.id)}
            className="shrink-0 rounded px-1 py-0.5 text-content/70 hover:bg-content/8"
          >
            {delivery.status === "failed" ? "Retry" : "Resume"}
          </button>
        ) : null}
      </div>
    ) : null;
  // In a Mono's chat a few emoji stand alone, like a reaction: no bubble,
  // time or actions.
  if (
    bubbleTail &&
    chat &&
    textOnly &&
    !pulsecode &&
    !messageLink &&
    isEmojiOnlyMessage(displayText)
  ) {
    return (
      <div
        data-prompt-anchor={block.id}
        data-message-delivery={delivery?.status}
        data-message-stack={compactFollowUp ? "true" : undefined}
        className={`user-message-row flex flex-col items-end pr-4 pl-14 ${chatSpacing}`}
      >
        <div
          data-chat-message={block.id}
          data-chat-message-role="user"
          className="relative select-none font-sans text-6xl leading-none"
        >
          {displayText.trim()}
          {block.monoReaction ? (
            <PulseAgentReactionBadge
              emoji={block.monoReaction}
              live={block.monoReaction !== reactionAtMount}
            />
          ) : null}
        </div>
        {deliveryControl}
      </div>
    );
  }

  return (
    <div
      data-prompt-anchor={block.id}
      data-message-delivery={delivery?.status}
      data-message-stack={compactFollowUp ? "true" : undefined}
      data-editing-last-turn={editing ? "true" : undefined}
      className={`user-message-row group/usermsg overflow-visible ${
        chat
          ? `flex flex-col items-end pr-4 pl-14 ${chatSpacing}`
          : "p-1.5 pb-4"
      }`}
    >
      <div
        className={`user-message-hover-zone min-w-0 overflow-visible ${chat ? "flex w-fit max-w-full flex-col items-end" : "w-full"}`}
      >
        {/* Photos and their bubble enter as one message. */}
        <div
          data-chat-message={photos.length ? block.id : undefined}
          data-chat-message-role={photos.length ? "user" : undefined}
          className={
            photos.length
              ? "flex min-w-0 max-w-full flex-col items-end gap-1"
              : "contents"
          }
        >
          {photos.length ? (
            <div className="flex max-w-full flex-wrap justify-end gap-1.5">
              {photos.map((file) => (
                <AttachmentChip key={file.id} attachment={file} photo />
              ))}
            </div>
          ) : null}
          {bubbleEmpty ? null : (
            <div
              data-draft={block.draft ? "true" : undefined}
              data-monocode={pulsecode ? "true" : undefined}
              data-chat-message={photos.length ? undefined : block.id}
              data-chat-message-role={photos.length ? undefined : "user"}
              className={`user-message-bubble relative min-w-0 px-3 py-2 font-sans text-content transition-[background-color] duration-200 ${
                block.draft
                  ? "border border-dashed border-content/30 bg-content/4"
                  : "bg-content/10"
              } ${editing ? "edit-last-turn-bubble" : ""} ${
                chat
                  ? `w-fit max-w-[min(100%,36rem)] ${singleLine ? "rounded-full" : "rounded-xl"}`
                  : "rounded-lg border border-content/10"
              }`}
              style={{ zIndex: stickyIndex }}
            >
              {bubbleAttachments?.length ? (
                <div
                  className={`flex flex-wrap gap-1.5 ${text || card || note ? "mb-2" : ""}`}
                >
                  {bubbleAttachments.map((file) => (
                    <AttachmentChip key={file.id} attachment={file} />
                  ))}
                </div>
              ) : null}
              {note ? (
                <div className={text || card ? "mb-2" : ""}>
                  <NoteMiniCard card={note} embedded />
                </div>
              ) : null}
              {card ? (
                <div className={text ? "mb-1.5" : undefined}>
                  <SecondOpinionCard card={card} />
                </div>
              ) : null}
              {messageLink ? (
                <div
                  ref={(element) => {
                    textRef.current = element;
                  }}
                  className="user-message-with-link min-w-0 whitespace-pre-wrap break-words font-sans text-sm"
                  data-selectable-agent-response={block.id}
                >
                  {messageLink.beforeText}
                  <UserLinkPreview link={messageLink.link} cwd={cwd} compact />
                  {messageLink.afterText}
                </div>
              ) : displayText ? (
                <pre
                  data-selectable-agent-response={block.id}
                  ref={(element) => {
                    textRef.current = element;
                  }}
                  className={`min-w-0 whitespace-pre-wrap break-words font-sans text-sm ${expanded ? "" : "line-clamp-4"}`}
                >
                  {displayText}
                </pre>
              ) : null}
              {overflows ? (
                <button
                  type="button"
                  aria-expanded={expanded}
                  className="mt-1 rounded px-1 py-0.5 text-xs text-content/60 hover:bg-content/8 hover:text-content"
                  onClick={toggle}
                >
                  {expanded ? "Show less" : "Show more"}
                </button>
              ) : null}
              {block.ciContext ? (
                <details
                  className="group/ci mt-2 min-w-0 border-t border-content/10 pt-2"
                  onClick={(event) => event.stopPropagation()}
                >
                  <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded text-xs text-content/50 transition-colors hover:text-content/80 focus-visible:outline focus-visible:outline-1 focus-visible:outline-content/40 [&::-webkit-details-marker]:hidden">
                    <ChevronRight className="size-3 shrink-0 transition-transform group-open/ci:rotate-90" />
                    <span>CI context</span>
                  </summary>
                  <p className="mt-2 text-xs text-content/50">
                    CI instructions and failure details included with this
                    request.
                  </p>
                  <pre className="mt-2 max-h-72 min-w-0 overflow-auto overscroll-contain rounded-md bg-content/5 p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-content/70">
                    {block.ciContext}
                  </pre>
                </details>
              ) : null}
              {block.draft ? (
                <div className="mt-2 flex items-center justify-between gap-4 border-t border-dashed border-content/20 pt-2">
                  <span className="flex items-center gap-1.5 text-xs text-content/50">
                    <CircleDashed className="size-3.5" strokeWidth={1.75} />
                    Draft
                  </span>
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Remove draft"
                      aria-label="Remove draft"
                      onClick={() => onRemoveDraft?.(block)}
                      className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-content/55 hover:bg-content/10 hover:text-content"
                    >
                      <Trash2 className="size-3.5" strokeWidth={1.75} />
                      Remove
                    </button>
                    <button
                      type="button"
                      title="Send draft"
                      aria-label="Send draft"
                      onClick={() => onSendDraft?.(block)}
                      className="primary-action flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-transform duration-150 active:scale-[0.97]"
                    >
                      Send
                      <ArrowUp className="size-3.5" strokeWidth={2.25} />
                    </button>
                  </span>
                </div>
              ) : null}
              {pulsecode ? (
                <PulsecodeSparkles
                  blockId={block.id}
                  startedAt={block.startedAt}
                />
              ) : block.intent === "plan" ? (
                <PlanStepsBurst
                  blockId={block.id}
                  startedAt={block.startedAt}
                />
              ) : block.intent === "orchestrate" ? (
                <OrchestratorConstellation
                  blockId={block.id}
                  startedAt={block.startedAt}
                />
              ) : null}
              {block.monoReaction ? (
                <PulseAgentReactionBadge
                  emoji={block.monoReaction}
                  live={block.monoReaction !== reactionAtMount}
                />
              ) : null}
            </div>
          )}
        </div>
        {deliveryControl}
        {!compactFollowUp &&
        (text || block.attachments?.length || messageAt != null || onEdit) ? (
          <div className="user-message-actions flex items-center gap-1 px-3 pt-1">
            {text || block.attachments?.length ? (
              <CopyTurnButton
                text={text}
                attachments={block.attachments}
                label="Copy message"
              />
            ) : null}
            {onEdit ? (
              <EditLastTurnButton onEdit={onEdit} editing={editing} />
            ) : null}
            {text && onSaveNote ? (
              <SaveNoteButton text={text} onSave={onSaveNote} />
            ) : null}
            {messageAt != null ? (
              <time
                dateTime={new Date(messageAt).toISOString()}
                title={new Date(messageAt).toLocaleString()}
                className="ml-1 font-sans text-xs text-content/40"
              >
                {formatClockTime(messageAt)}
              </time>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
