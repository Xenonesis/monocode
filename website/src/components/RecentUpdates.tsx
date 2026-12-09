import { Brain, Mic, SlidersHorizontal } from "lucide-react";

const UPDATES = [
  {
    title: "Voice Dictation",
    badge: "VoicePill",
    description:
      "Speak your next prompt instead of typing. The composer shows a live waveform, supports tap-to-start or hold-to-talk, and lets you slide away to cancel. Windows uses native speech-to-text, with mic permission handling and a Settings toggle.",
    Icon: Mic,
    snippet: "hold to talk · slide to cancel",
  },
  {
    title: "Effort Control",
    badge: "Faster → Smarter",
    description:
      "Set how hard the model works for a session. Drag the slider or use the arrow keys; higher effort gives the model more time to think before answering, and the choice follows the model you pick.",
    Icon: SlidersHorizontal,
    snippet: "drag or use arrow keys",
  },
  {
    title: "Live Thinking",
    badge: "ThoughtLine",
    description:
      "See the reasoning as it happens. ThoughtLine streams each thinking step with an elapsed timer, expands for detail, and settles into a calm collapse when the turn finishes.",
    Icon: Brain,
    snippet: "expand steps · live timer · settle",
  },
];

export function RecentUpdates() {
  return (
    <section id="updates" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
      <div className="max-w-2xl">
        <p className="font-mono text-xs font-medium uppercase tracking-widest text-[var(--color-accent)]">
          What&apos;s new
        </p>
        <h2 className="mt-2 font-[family-name:var(--font-space-grotesk)] text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">
          Recent PulseCode updates
        </h2>
        <p className="mt-3 text-base leading-relaxed text-[var(--color-muted-foreground)]">
          New ways to speak your intent, steer the model, and follow its reasoning.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
        {UPDATES.map(({ title, badge, description, Icon, snippet }) => (
          <article
            key={title}
            className="group flex flex-col justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)]/85 p-6 backdrop-blur-sm transition-colors duration-200 hover:border-[var(--color-border-strong)]"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] text-[var(--color-accent)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-background)] px-2.5 py-1 font-mono text-xs text-[var(--color-muted-foreground)]">
                  {badge}
                </span>
              </div>

              <h3 className="mt-5 font-[family-name:var(--font-space-grotesk)] text-xl font-semibold text-[var(--color-foreground)]">
                {title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--color-muted-foreground)]">
                {description}
              </p>
            </div>

            <div className="mt-6 rounded-lg border border-[var(--color-border)]/80 bg-[var(--color-code-bg)] px-3 py-2 font-mono text-xs text-[var(--color-subtle-foreground)]">
              {snippet}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}