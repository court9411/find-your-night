"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { readCachedCoords, GEO_COORDS_KEY, GEO_DENIED_KEY } from "@/lib/geoStorage";
import { useLocation } from "@/lib/useLocation";
import { getAnonId } from "@/lib/anon";
import { track } from "@/lib/analytics";
import { createClient } from "@/lib/supabase/client";
import { Coords } from "@/lib/geo";
import { PlanBudget, PlanGroup, PlanMode, PlanResult } from "@/lib/planBuilder";
import PlanResults from "@/components/plan/PlanResults";
import StaticPreferenceOnboarding, {
  StaticPreferenceAnswers,
} from "@/components/onboarding/StaticPreferenceOnboarding";

type Step = "checking" | "onboarding" | "mode" | "group" | "budget" | "loading" | "results" | "error";

interface Option<T> {
  value: T;
  label: string;
  sub: string;
}

const MODE_OPTIONS: Option<PlanMode>[] = [
  { value: "night", label: "Night person", sub: "Bars, clubs, late-night energy" },
  { value: "day", label: "Daytime adventure", sub: "Outdoor, brunch, daylight hours" },
];

const GROUP_OPTIONS: Option<PlanGroup>[] = [
  { value: "solo", label: "Solo", sub: "Just me" },
  { value: "2", label: "2", sub: "Me and one other" },
  { value: "3-5", label: "3-5", sub: "Small group" },
  { value: "6+", label: "6+", sub: "Big crew" },
];

const BUDGET_OPTIONS: Option<PlanBudget>[] = [
  { value: "cheap", label: "Keep it cheap", sub: "$ · happy hours, no-cover spots" },
  { value: "mid", label: "Normal night out", sub: "$$ · nothing crazy" },
  { value: "splurge", label: "Treat ourselves", sub: "$$$ · worth it tonight" },
  { value: "any", label: "Doesn't matter", sub: "Just show me the best" },
];

function PrimaryButton({ children, onClick, disabled }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="w-full h-14 rounded-full bg-accent text-black font-display font-bold text-lg active:scale-[0.98] transition-transform disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function Question<T extends string>({
  step,
  title,
  sub,
  options,
  value,
  onChange,
  onNext,
  nextLabel,
  onClose,
}: {
  step: number;
  title: string;
  sub: string;
  options: Option<T>[];
  value: T | null;
  onChange: (v: T) => void;
  onNext: () => void;
  nextLabel: string;
  onClose: () => void;
}) {
  return (
    <main className="relative flex flex-col justify-between min-h-[calc(100dvh_-_var(--nav-space,0px))] px-gutter pt-6 pb-6">
      <div className="animate-fadeUp opacity-0">
        <div className="flex items-center justify-between h-11">
          <p className="text-meta text-muted">Question {step} of 3</p>
          <button type="button" onClick={onClose} className="h-11 px-2 -mr-2 text-meta text-muted active:opacity-70">
            Close
          </button>
        </div>
        <h2 className="mt-8 font-display font-bold text-[28px] leading-tight">{title}</h2>
        <p className="mt-2 text-sm text-muted">{sub}</p>

        <div className="mt-6 flex flex-col gap-3" role="radiogroup" aria-label={title}>
          {options.map((opt) => {
            const isOn = value === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={isOn}
                onClick={() => onChange(opt.value)}
                className={`w-full min-h-[64px] px-5 py-3.5 rounded-card flex flex-col items-start text-left transition-colors active:scale-[0.98] ${
                  isOn ? "bg-accent text-black" : "bg-surface border border-line"
                }`}
              >
                <span className="font-display font-bold text-lg">{opt.label}</span>
                <span className={`text-sm mt-0.5 ${isOn ? "text-black/80" : "text-muted"}`}>{opt.sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-6">
        <PrimaryButton onClick={onNext} disabled={!value}>
          {nextLabel}
        </PrimaryButton>
      </div>
    </main>
  );
}

const SHORT_LOCATION_WAIT_MS = 6000;

export default function PlanMyNight() {
  const router = useRouter();
  const { request: requestLocation } = useLocation();
  const [step, setStep] = useState<Step>("checking");
  const [mode, setMode] = useState<PlanMode | null>(null);
  const [group, setGroup] = useState<PlanGroup | null>(null);
  const [budget, setBudget] = useState<PlanBudget | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [result, setResult] = useState<PlanResult | null>(null);
  const [origin, setOrigin] = useState<Coords | null>(null);
  const [shuffling, setShuffling] = useState(false);

  // One-time gate: an existing user who never completed the static
  // onboarding questions sees them here first (checked server-side so it
  // works cross-device). Anonymous users skip straight through.
  useEffect(() => {
    let cancelled = false;
    async function loadUserAndGate() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (cancelled) return;
      setUserId(user?.id ?? null);
      if (!user) {
        setStep("mode");
        return;
      }
      try {
        const res = await fetch("/api/profile", { cache: "no-store" });
        if (!res.ok) throw new Error(`/api/profile returned ${res.status}`);
        const { profile } = await res.json();
        if (!cancelled) setStep(profile?.onboarding_completed_at ? "mode" : "onboarding");
      } catch (err) {
        // Fail closed: worst case an onboarded user sees the questions again.
        console.error("Picker onboarding gate check failed:", err);
        if (!cancelled) setStep("onboarding");
      }
    }
    loadUserAndGate();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleOnboardingComplete(answers: StaticPreferenceAnswers) {
    fetch("/api/onboarding/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId,
        anonId: safeAnonId(),
        activityInterests: answers.activityInterests,
        musicPrefs: answers.musicPrefs,
        priceLevels: answers.priceLevels,
      }),
    }).catch(() => {});
    setStep("mode");
  }

  /** A real fix if we have or can quickly get one; null means "plan city-wide". */
  async function resolveOrigin(): Promise<Coords | null> {
    const cached = readCachedCoords();
    if (cached.precise) return { lat: cached.lat, lng: cached.lng };
    try {
      if (sessionStorage.getItem(GEO_DENIED_KEY) === "1") return null;
    } catch {}
    try {
      const loc = await Promise.race([
        requestLocation(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), SHORT_LOCATION_WAIT_MS)),
      ]);
      const next = { lat: loc.lat, lng: loc.lng };
      try {
        sessionStorage.setItem(GEO_COORDS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    } catch {
      return null;
    }
  }

  async function fetchPlans(args: { origin: Coords | null; seed: number; avoidIds: string[] }): Promise<PlanResult> {
    const res = await fetch("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        group,
        budget,
        lat: args.origin?.lat ?? null,
        lng: args.origin?.lng ?? null,
        anonId: safeAnonId(),
        seed: args.seed,
        avoidIds: args.avoidIds,
      }),
    });
    if (!res.ok) throw new Error(`/api/plan returned ${res.status}`);
    const data = (await res.json()) as PlanResult;
    if (!data.plans || data.plans.length === 0) throw new Error("no plans");
    return data;
  }

  async function buildPlan() {
    setStep("loading");
    try {
      const here = await resolveOrigin();
      setOrigin(here);
      const data = await fetchPlans({ origin: here, seed: 1, avoidIds: [] });
      setResult(data);
      setStep("results");
      track("picker_completed", { mode, group, budget, plans: data.plans.length, ladder_step: data.step, has_location: !!here });
    } catch (err) {
      console.error("Plan My Night failed:", err);
      setStep("error");
    }
  }

  async function shuffle() {
    if (!result) return;
    setShuffling(true);
    try {
      const avoidIds = result.plans.flatMap((p) => p.stops.map((s) => s.id));
      setResult(await fetchPlans({ origin, seed: Date.now() % 1_000_000_007, avoidIds }));
      track("plan_shuffled", { mode, group, budget });
    } catch (err) {
      // Keep the current plans rather than blanking the screen.
      console.error("Shuffle failed:", err);
    } finally {
      setShuffling(false);
    }
  }

  const close = () => router.push("/results");

  if (step === "checking") return <main className="min-h-[calc(100dvh_-_var(--nav-space,0px))]" />;
  if (step === "onboarding") return <StaticPreferenceOnboarding onComplete={handleOnboardingComplete} />;

  if (step === "mode") {
    return (
      <Question
        step={1}
        title="Night person, or daytime adventure?"
        sub="We'll build 3 plans around this."
        options={MODE_OPTIONS}
        value={mode}
        onChange={setMode}
        onNext={() => setStep("group")}
        nextLabel="Next"
        onClose={close}
      />
    );
  }

  if (step === "group") {
    return (
      <Question
        step={2}
        title="Who's coming?"
        sub="Shapes how big the night gets."
        options={GROUP_OPTIONS}
        value={group}
        onChange={setGroup}
        onNext={() => setStep("budget")}
        nextLabel="Next"
        onClose={close}
      />
    );
  }

  if (step === "budget") {
    return (
      <Question
        step={3}
        title="What's the budget?"
        sub="We'll stretch it if we have to — and tell you."
        options={BUDGET_OPTIONS}
        value={budget}
        onChange={setBudget}
        onNext={buildPlan}
        nextLabel="Plan my night"
        onClose={close}
      />
    );
  }

  if (step === "loading") {
    return (
      <main className="flex flex-col items-center justify-center min-h-[calc(100dvh_-_var(--nav-space,0px))] px-gutter gap-3 text-center">
        <span className="w-10 h-10 rounded-full border-2 border-line border-t-accent animate-spin" aria-hidden />
        <p className="font-display font-bold text-lg">Building your night…</p>
        <p className="text-meta text-muted">Checking what&apos;s open and what&apos;s on.</p>
      </main>
    );
  }

  if (step === "error" || !result) {
    return (
      <main className="flex flex-col items-center justify-center min-h-[calc(100dvh_-_var(--nav-space,0px))] gap-4 px-gutter text-center">
        <p className="font-display font-bold text-lg">Couldn&apos;t build a plan just now</p>
        <p className="text-meta text-muted max-w-xs">That&apos;s on us, not your answers. Try again, or browse what&apos;s on tonight.</p>
        <div className="flex flex-col gap-2 w-full max-w-xs">
          <PrimaryButton onClick={buildPlan}>Try again</PrimaryButton>
          <button type="button" onClick={close} className="h-11 text-[15px] font-semibold text-muted active:opacity-70">
            See what&apos;s on tonight
          </button>
        </div>
      </main>
    );
  }

  return (
    <PlanResults
      result={result}
      userId={userId}
      shuffling={shuffling}
      noLocation={!origin}
      onShuffle={shuffle}
      onBack={close}
    />
  );
}

function safeAnonId(): string | null {
  try {
    return getAnonId();
  } catch {
    return null;
  }
}
