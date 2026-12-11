import { useEffect, useId, useMemo, useState } from "react";
import {
  DEFAULT_CHANGELOG_FLOOR,
  compareReleaseNotes,
  formatReleaseDate,
  presentReleaseNotes,
  releaseHistorySince,
  releaseNotesTitle,
  type ChangelogChangeItem,
} from "../model/releaseNotes";
import { AgentMarkdown } from "../../features/sessions/ui/AgentMarkdown";
import { Modal } from "../../shared/ui/Modal";
import { GitCompare, Sparkles, Wrench } from "../../shared/ui/icons";

type Props = {
  version: string;
  previousVersion?: string | null;
  notes?: string | null;
  onClose: () => void;
};

type BodyProps = {
  version: string;
  previousVersion?: string | null;
  notes?: string | null;
  changelog?: string;
};

function ChangeGroup({
  heading,
  icon,
  items,
  showVersionBadges,
  accent,
}: {
  heading: string;
  icon: "major" | "minor";
  items: ChangelogChangeItem[];
  showVersionBadges: boolean;
  accent?: boolean;
}) {
  if (items.length === 0) return null;

  return (
    <section aria-label={heading} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-content/75 [text-wrap:balance]">
          {icon === "major" ? (
            <Sparkles className="size-3.5 shrink-0 text-accent" aria-hidden />
          ) : (
            <Wrench className="size-3.5 shrink-0 text-content/60" aria-hidden />
          )}
          <span className="truncate">{heading}</span>
        </h3>
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
            accent
              ? "bg-accent/15 text-accent"
              : "bg-content/10 text-content/70"
          }`}
          aria-label={`${items.length} ${heading.toLowerCase()}`}
        >
          {items.length}
        </span>
      </div>
      <ul
        className={`divide-y divide-content/8 rounded-lg border ${
          accent
            ? "border-accent/25 bg-accent/[0.04]"
            : "border-content/10 bg-content/[0.03]"
        }`}
      >
        {items.map((item, idx) => (
          <li
            key={`${item.version}-${item.section}-${idx}`}
            className="flex items-start justify-between gap-3 px-3.5 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <AgentMarkdown
                className="whats-new-md text-[13px] leading-relaxed"
                text={item.markdown}
                streaming={false}
              />
            </div>
            {showVersionBadges ? (
              <span className="mt-0.5 inline-flex items-center rounded-md border border-content/12 bg-background-base/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-content/65 whitespace-nowrap shrink-0">
                v{item.version}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function WhatsNewBody({
  version,
  previousVersion,
  notes,
  changelog,
}: BodyProps) {
  const selectId = useId();
  const normalizedVersion = version.trim().replace(/^v(?=\d)/i, "");
  const title = releaseNotesTitle(version);

  const history = useMemo(
    () => releaseHistorySince(DEFAULT_CHANGELOG_FLOOR, changelog),
    [changelog],
  );
  const inPulseHistory = history.some(
    (entry) => entry.version === normalizedVersion,
  );
  const legacyNotes = useMemo(
    () =>
      !inPulseHistory && !notes?.trim()
        ? presentReleaseNotes(version, changelog)
        : null,
    [inPulseHistory, notes, version, changelog],
  );

  const initialComparison = useMemo(
    () =>
      compareReleaseNotes({
        currentVersion: version,
        previousVersion,
        changelog,
        fallbackNotes: notes,
      }),
    [version, previousVersion, changelog, notes],
  );

  const defaultBaseline = useMemo(() => {
    const explicit = previousVersion?.trim().replace(/^v(?=\d)/i, "");
    if (explicit && explicit !== normalizedVersion) return explicit;
    return initialComparison.availableBaselines[0]?.version ?? "";
  }, [previousVersion, normalizedVersion, initialComparison.availableBaselines]);

  const [compareFrom, setCompareFrom] = useState<string>(defaultBaseline);

  useEffect(() => {
    setCompareFrom(defaultBaseline);
  }, [defaultBaseline]);

  const comparison = useMemo(
    () =>
      compareReleaseNotes({
        currentVersion: version,
        previousVersion: compareFrom || null,
        changelog,
        fallbackNotes: notes,
      }),
    [version, compareFrom, changelog, notes],
  );

  if (legacyNotes) {
    return (
      <article aria-label={title} className="px-5 py-4 scroll-pb-4">
        <AgentMarkdown
          className="whats-new-md"
          text={legacyNotes.markdown}
          streaming={false}
        />
      </article>
    );
  }

  const hasStructuredItems =
    comparison.majorItems.length > 0 || comparison.minorItems.length > 0;
  const showVersionBadges = comparison.includedVersions.length > 1;
  const customBaselineMissing =
    Boolean(compareFrom) &&
    !comparison.availableBaselines.some((b) => b.version === compareFrom);

  return (
    <article
      aria-label={title}
      className="flex flex-col gap-4 px-5 py-4 scroll-pb-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-content/10 bg-content/[0.04] px-3.5 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <GitCompare className="size-4 shrink-0 text-accent" aria-hidden />
          {comparison.previousVersion ? (
            <>
              <span
                className="inline-flex items-center gap-1.5 rounded-md border border-content/12 bg-background-base px-2 py-0.5 font-mono text-[12px] font-medium text-content whitespace-nowrap shrink-0"
                aria-label={`Comparing changes from version ${comparison.previousVersion} to ${comparison.currentVersion}`}
              >
                <span>v{comparison.previousVersion}</span>
                <span className="text-content/40" aria-hidden>
                  →
                </span>
                <span className="text-accent">
                  v{comparison.currentVersion}
                </span>
              </span>
              <span className="inline-flex items-center rounded-md bg-accent/12 px-2 py-0.5 text-[11px] font-medium text-accent whitespace-nowrap shrink-0">
                Across {comparison.includedVersions.length}{" "}
                {comparison.includedVersions.length === 1
                  ? "release"
                  : "releases"}
              </span>
            </>
          ) : (
            <span className="inline-flex items-center rounded-md border border-content/12 bg-background-base px-2 py-0.5 font-mono text-[12px] font-medium text-content whitespace-nowrap shrink-0">
              v{comparison.currentVersion}
            </span>
          )}
        </div>

        {comparison.availableBaselines.length > 0 || customBaselineMissing ? (
          <div className="flex shrink-0 items-center gap-2">
            <label
              htmlFor={selectId}
              className="text-[11px] font-medium text-content/55 whitespace-nowrap"
            >
              Compare from
            </label>
            <select
              id={selectId}
              aria-label="Compare from previous version"
              value={compareFrom}
              onChange={(event) => setCompareFrom(event.target.value)}
              className="h-7 rounded-md border border-content/15 bg-background-base px-2 text-[12px] text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <option value="">Only v{comparison.currentVersion}</option>
              {customBaselineMissing ? (
                <option value={compareFrom}>
                  v{compareFrom} (prior install)
                </option>
              ) : null}
              {comparison.availableBaselines.map((baseline) => (
                <option key={baseline.version} value={baseline.version}>
                  v{baseline.version}
                  {baseline.date
                    ? ` (${formatReleaseDate(baseline.date)})`
                    : ""}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {hasStructuredItems ? (
        <div className="flex flex-col gap-4">
          <ChangeGroup
            heading="Major changes"
            icon="major"
            items={comparison.majorItems}
            showVersionBadges={showVersionBadges}
            accent
          />
          <ChangeGroup
            heading="Minor changes & fixes"
            icon="minor"
            items={comparison.minorItems}
            showVersionBadges={showVersionBadges}
          />
        </div>
      ) : null}

      {comparison.unparsedFallbackMarkdown ? (
        <AgentMarkdown
          className="whats-new-md"
          text={comparison.unparsedFallbackMarkdown}
          streaming={false}
        />
      ) : !hasStructuredItems ? (
        <p className="text-[13px] text-content/60">
          Release notes for this version are not available in this build.
        </p>
      ) : null}
    </article>
  );
}

export function WhatsNewDialog({
  version,
  previousVersion,
  notes,
  onClose,
}: Props) {
  const releaseInfo = presentReleaseNotes(version);
  const date = releaseInfo?.date ? formatReleaseDate(releaseInfo.date) : null;

  return (
    <Modal
      onClose={onClose}
      title="What's new"
      description={`PulseCode ${version}${date ? ` · ${date}` : ""}`}
      size="md"
      className="h-[min(76vh,680px)]"
    >
      <div className="flex min-h-full flex-col justify-between">
        <WhatsNewBody
          version={version}
          previousVersion={previousVersion}
          notes={notes}
        />
        <footer className="sticky bottom-0 z-[1] flex items-center justify-between gap-3 border-t border-content/10 bg-background-base/90 px-5 py-3 backdrop-blur-sm">
          <span className="text-[11px] text-content/50">
            PulseCode changelog 0.1.1+
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-accent px-3.5 py-1.5 text-[12px] font-medium text-white hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-background-base"
          >
            Got it
          </button>
        </footer>
      </div>
    </Modal>
  );
}
