"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Info, Shuffle, Share2 } from "lucide-react";
import Chip from "@/components/ui/Chip";
import FallbackImage from "@/components/ui/FallbackImage";
import SaveButton from "@/components/SaveButton";
import Toast from "@/components/ui/Toast";
import { Plan, PlanResult, PlanStop } from "@/lib/planBuilder";
import { logAction } from "@/lib/track-action";
import { getAnonId } from "@/lib/anon";
import { track } from "@/lib/analytics";
import { seedPickerAffinity } from "@/lib/pickerAffinity";

interface Props {
  result: PlanResult;
  userId: string | null;
  shuffling: boolean;
  /** True when the plan was built without the user's location. */
  noLocation: boolean;
  onShuffle: () => void;
  onBack: () => void;
}

function shareText(plan: Plan, when: string): string {
  const lines = plan.stops.map((s) => `${s.timeLabel} · ${s.roleLabel}: ${s.title}${s.place ? ` (${s.place})` : ""}`);
  return [`My ${plan.title} — ${when}`, ...lines].join("\n");
}

function StopRow({ stop, userId, last }: { stop: PlanStop; userId: string | null; last: boolean }) {
  return (
    <li className="relative flex gap-3">
      {/* Time + rail */}
      <div className="flex flex-col items-center w-14 shrink-0">
        <span className="text-[13px] font-bold text-foreground leading-none pt-1.5 whitespace-nowrap">{stop.timeLabel}</span>
        <span className="mt-2 w-2.5 h-2.5 rounded-full bg-foreground/80" aria-hidden />
        {!last && <span className="flex-1 w-px bg-line mt-1" aria-hidden />}
      </div>

      <div className="flex-1 min-w-0 pb-2">
        <div className="flex items-start gap-1">
          <Link
            href={stop.href}
            onClick={() =>
              logAction({ userId, anonId: getAnonId(), targetType: stop.kind, targetId: stop.id, actionType: "clicked" })
            }
            className="flex-1 min-w-0 flex gap-3 rounded-card active:opacity-70 transition-opacity"
          >
            <div className="flex-none w-16 h-16 rounded-thumb overflow-hidden bg-surface-2">
              <FallbackImage
                src={stop.imageUrl}
                name={stop.title}
                hints={stop.hints}
                size="thumb"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{stop.roleLabel}</p>
              <p className="text-card-title text-foreground line-clamp-2">{stop.title}</p>
              {(stop.place || stop.cost) && (
                <p className="text-meta text-muted truncate">{[stop.place, stop.cost].filter(Boolean).join(" · ")}</p>
              )}
            </div>
          </Link>
          {stop.save && (
            <SaveButton
              itemType={stop.save.itemType}
              itemId={stop.save.itemId}
              scoringTargetId={stop.save.scoringTargetId}
              className="flex-none -mt-1"
            />
          )}
        </div>
        <p className="mt-1.5 text-[13px] leading-snug text-foreground/85">{stop.why}</p>
      </div>
    </li>
  );
}

function Hop({ label }: { label: string }) {
  return (
    <li className="flex gap-3" aria-label={`Next stop: ${label}`}>
      <div className="flex justify-center w-14 shrink-0">
        <span className="w-px bg-line" aria-hidden />
      </div>
      <p className="flex-1 py-1.5 text-meta text-muted">{label}</p>
    </li>
  );
}

/**
 * Plan My Night results: Easy / Big / Cheap & Fun, one timeline at a time.
 * Every stop links to its detail page and can be saved.
 */
export default function PlanResults({ result, userId, shuffling, noLocation, onShuffle, onBack }: Props) {
  const [active, setActive] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const plan = result.plans[Math.min(active, result.plans.length - 1)];

  async function handleShare() {
    const text = shareText(plan, result.when);
    const url = `${window.location.origin}/picker`;
    const venueIds = plan.stops.filter((s) => s.kind === "venue").map((s) => s.id);
    // Sharing a plan is a strong "yes" — teach the ranking what they liked.
    seedPickerAffinity({ userId, anonId: getAnonId(), likedVenueIds: venueIds });
    track("plan_shared", { plan: plan.kind, method: typeof navigator.share === "function" ? "native" : "clipboard" });
    if (navigator.share) {
      try {
        await navigator.share({ title: `${plan.title} — Find Your Night`, text, url });
      } catch {
        // cancelled
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setToast("Plan copied — paste it to your group");
    } catch {
      setToast("Couldn't share from this browser");
    }
  }

  const notice = result.notice ?? (noLocation ? "Turn on location for plans close to you." : null);

  return (
    <main className="flex flex-col min-h-[calc(100dvh_-_var(--nav-space,0px))] pb-28">
      <header className="flex items-center gap-2 px-2 pt-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Tonight"
          className="w-11 h-11 flex items-center justify-center rounded-full text-foreground active:opacity-70"
        >
          <ArrowLeft size={20} aria-hidden />
        </button>
        <div className="min-w-0">
          <h1 className="text-title leading-tight">Your night</h1>
          <p className="text-meta text-muted">
            {result.when} · {result.plans.length} {result.plans.length === 1 ? "plan" : "plans"}
          </p>
        </div>
      </header>

      {notice && (
        <p className="mx-gutter mt-3 flex items-start gap-2 rounded-card bg-surface-2 border border-line px-3 py-2.5 text-[13px] leading-snug text-foreground/90">
          <Info size={16} className="shrink-0 mt-px text-muted" aria-hidden />
          {notice}
        </p>
      )}

      <div className="flex gap-2 px-gutter pt-4 overflow-x-auto" role="group" aria-label="Plans">
        {result.plans.map((p, i) => (
          <Chip key={p.kind} active={i === active} onClick={() => setActive(i)}>
            {p.title}
          </Chip>
        ))}
      </div>

      <section className={`px-gutter pt-4 transition-opacity ${shuffling ? "opacity-40" : ""}`} aria-live="polite">
        <p className="text-meta text-muted mb-4">{[plan.tagline, plan.cost].filter(Boolean).join(" · ")}</p>
        <ol className="flex flex-col">
          {plan.stops.map((stop, i) => (
            <PlanStopItem key={stop.id} stop={stop} userId={userId} last={i === plan.stops.length - 1} />
          ))}
        </ol>
      </section>

      <div
        className="fixed inset-x-0 z-40 flex gap-3 px-gutter py-3 bg-background/95 backdrop-blur border-t border-line"
        style={{ bottom: "var(--nav-space, 0px)" }}
      >
        <button
          type="button"
          onClick={onShuffle}
          disabled={shuffling}
          className="flex-1 h-12 inline-flex items-center justify-center gap-2 rounded-full border border-line bg-surface text-[15px] font-bold text-foreground active:scale-[0.98] transition-transform disabled:opacity-50"
        >
          <Shuffle size={18} aria-hidden />
          {shuffling ? "Shuffling…" : "Shuffle"}
        </button>
        <button
          type="button"
          onClick={handleShare}
          className="flex-1 h-12 inline-flex items-center justify-center gap-2 rounded-full bg-accent text-black text-[15px] font-bold active:scale-[0.98] transition-transform"
        >
          <Share2 size={18} aria-hidden />
          Share plan
        </button>
      </div>

      {/* Lifted above the Shuffle / Share bar. */}
      <Toast message={toast} onDone={() => setToast(null)} offset={84} />
    </main>
  );
}

function PlanStopItem({ stop, userId, last }: { stop: PlanStop; userId: string | null; last: boolean }) {
  return (
    <>
      {stop.hop && <Hop label={stop.hop} />}
      <StopRow stop={stop} userId={userId} last={last} />
    </>
  );
}
