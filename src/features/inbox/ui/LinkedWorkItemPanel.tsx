import { openUrl } from "@tauri-apps/plugin-opener";
import { CircleX, ExternalLink, LoaderCircle, PanelLeft } from "../../../shared/ui/icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconButton } from "../../../app/shell/TitleBar";
import { useDragResize } from "../../../shared/hooks/useDragResize";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { githubWorkItem, inboxItemKey, inboxProjectsForRail, peekGithubWorkItem } from "../model/githubTasks";
import type { InboxItem } from "../model/githubTasks";
import type { RecentProject } from "../../projects/model/recents";
import type { LinkedWorkItem } from "../../sessions/model/session";
import {
  ACTION_OUTLINE,
  LINKED_PANEL_DEFAULT_WIDTH,
  LINKED_PANEL_MIN_WIDTH,
  inboxProjectOptions,
} from "./InboxPrimitives";
import type { CiRepairProps } from "./InboxPrimitives";
import { InboxDetail } from "./InboxDetail";

let rememberedLinkedPanelWidth = LINKED_PANEL_DEFAULT_WIDTH;

export function LinkedWorkItemPanel({
  repairSessions,
  onRepairChecks,
  onOpenSession,
  target,
  cwd,
  recents,
  visible = true,
  onClose,
}: {
  repairSessions?: CiRepairProps["repairSessions"];
  onRepairChecks?: CiRepairProps["onRepairChecks"];
  onOpenSession?: (sessionId: string) => void | Promise<void>;
  target: LinkedWorkItem;
  cwd: string;
  recents: RecentProject[];
  visible?: boolean;
  onClose: () => void;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const logos = useTabGroupLogos();
  const projects = useMemo(
    () => inboxProjectsForRail(recents, cwd),
    [cwd, recents],
  );
  const projectOptions = useMemo(
    () => inboxProjectOptions(projects, logos),
    [logos, projects],
  );
  const cachedItem = peekGithubWorkItem(
    target.repo,
    target.kind,
    target.number,
  );
  const [item, setItem] = useState<InboxItem | null>(() =>
    cachedItem ? { ...cachedItem, projectPath: cwd, provider: "github" } : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(cachedItem == null);
  const resize = useDragResize({
    min: LINKED_PANEL_MIN_WIDTH,
    max: () =>
      Math.max(
        LINKED_PANEL_MIN_WIDTH,
        Math.round(
          (typeof window === "undefined"
            ? LINKED_PANEL_DEFAULT_WIDTH / 0.65
            : window.innerWidth) * 0.65,
        ),
      ),
    defaultWidth: LINKED_PANEL_DEFAULT_WIDTH,
    initial: rememberedLinkedPanelWidth,
    direction: "left",
    onCommit: (width) => {
      rememberedLinkedPanelWidth = width;
    },
  });

  useEffect(() => {
    let cancelled = false;
    const cached = peekGithubWorkItem(target.repo, target.kind, target.number);
    setItem(
      cached ? { ...cached, projectPath: cwd, provider: "github" } : null,
    );
    setError(null);
    setLoading(cached == null);
    void githubWorkItem(cwd, target.repo, target.kind, target.number)
      .then((next) => {
        if (cancelled) return;
        setItem({ ...next, projectPath: cwd, provider: "github" });
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cwd, target.kind, target.number, target.repo]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, false);
    return () => window.removeEventListener("keydown", onKey, false);
  }, [visible]);

  // The pane takes its full width up front so the sessions reflow once, then
  // the sheet slides in on a transform. Animating the width instead would
  // rewrap the transcript and resize terminals on every frame.
  const [opening, setOpening] = useState(
    () =>
      visible &&
      !(
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ),
  );
  useEffect(() => {
    if (!visible) setOpening(false);
  }, [visible]);
  const contentKey = item ? inboxItemKey(item) : error ? "error" : "loading";
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  const kindLabel = target.kind === "pr" ? "Pull request" : "Issue";
  return (
    <aside
      ref={resize.setPaneRef}
      aria-label={`Linked ${kindLabel.toLowerCase()} #${target.number}`}
      aria-busy={loading}
      aria-hidden={!visible}
      inert={!visible || undefined}
      data-linked-work-item-panel
      onAnimationEnd={(event) => {
        if (event.animationName === "linked-panel-slide") setOpening(false);
      }}
      className={`relative min-h-0 max-w-full shrink-0 flex-col text-content max-[950px]:absolute max-[950px]:inset-y-0 max-[950px]:right-0 max-[950px]:z-30 max-[950px]:shadow-2xl ${
        visible ? "flex" : "hidden"
      } ${opening ? "overflow-hidden" : ""}`}
    >
      <div
        role="separator"
        aria-label={`Resize linked ${kindLabel.toLowerCase()} panel`}
        aria-orientation="vertical"
        onPointerDown={resize.onPointerDown}
        onDoubleClick={resize.onDoubleClick}
        className={`absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none ${
          resize.dragging ? "bg-content/15" : "hover:bg-content/10"
        }`}
      />
      <div
        className={`relative flex min-h-0 flex-1 flex-col border-l border-stroke ${
          opening ? "linked-panel-slide" : ""
        }`}
      >
        <div className="absolute top-[5px] right-2 z-30">
          <IconButton
            label={`Close ${kindLabel.toLowerCase()} panel`}
            onClick={onClose}
          >
            <PanelLeft className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        </div>
        <div
          key={contentKey}
          onAnimationEnd={(event) => {
            if (event.animationName === "linked-panel-reveal") {
              setRevealedKey(contentKey);
            }
          }}
          className={`@container/linked min-h-0 min-w-0 flex-1 ${
            revealedKey === contentKey ? "" : "linked-panel-reveal"
          }`}
        >
          {item ? (
            <InboxDetail
              key={inboxItemKey(item)}
              item={item}
              cwd={cwd}
              projects={projectOptions}
              revision={0}
              relatedSessions={[]}
              mode="panel"
              visible={visible}
              repairSessions={repairSessions}
              onRepairChecks={onRepairChecks}
              onOpenSession={onOpenSession}
              onItemChange={setItem}
            />
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
              <CircleX className="size-5 text-rose-400/90" strokeWidth={1.75} />
              <p role="alert" className="max-w-sm text-[12px] text-content/55">
                {error}
              </p>
              <button
                type="button"
                onClick={() => void openUrl(target.url)}
                className={ACTION_OUTLINE}
              >
                <ExternalLink className="size-3.5" strokeWidth={1.75} />
                Open on GitHub
              </button>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-content/40">
              <LoaderCircle
                className="size-4 animate-spin"
                strokeWidth={1.75}
              />
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
