"use client";

import { useState } from "react";
import { Sparkle, Star } from "lucide-react";
import { ACTIVITY_OPTIONS, ACTIVITY_OPTION_LABELS, BUDGET_OPTIONS, MUSIC_OPTIONS } from "@/lib/preferenceOptions";
import {
  DrinksIcon,
  LiveMusicIcon,
  ComedyIcon,
  FoodDrinksIcon,
  RooftopIcon,
  FreshAirIcon,
  ArtsEventsIcon,
  DancingIcon,
} from "@/components/VibeIcons";
import OnboardingProgress from "@/components/onboarding/OnboardingProgress";

// Order matches ACTIVITY_OPTIONS exactly: Drinks, Live Music, Comedy, Food,
// Rooftops, Outdoors, Arts, Dancing. Exported so OnboardingFlow's
// LearningScreen can look icons up by the same ACTIVITY_OPTIONS index.
export const ACTIVITY_ICONS = [
  DrinksIcon,
  LiveMusicIcon,
  ComedyIcon,
  FoodDrinksIcon,
  RooftopIcon,
  FreshAirIcon,
  ArtsEventsIcon,
  DancingIcon,
];

const BUDGET_DESCRIPTIONS: Record<number, string> = {
  1: "Free / cheap",
  2: "Casual",
  3: "Nice night out",
  4: "Splurge",
};

export interface StaticPreferenceAnswers {
  activityInterests: string[];
  musicPrefs: string[];
  priceLevels: number[];
}

interface Props {
  onComplete: (answers: StaticPreferenceAnswers) => void;
}

type Screen = "activity" | "music" | "price";
const TOTAL_SCREENS = 3;

function PrimaryButton({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-full rounded-full bg-accent hover:bg-accent-hover text-black font-display font-bold text-lg tracking-wide py-4 active:scale-[0.98] transition-transform disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function SkipCorner({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="absolute top-6 right-5 text-xs text-muted/50 hover:text-muted transition-colors z-10"
    >
      Skip
    </button>
  );
}

// Same decorative scatter as the Picks hero (app/results/page.tsx) — fill-only
// (stroke off) so lucide's Star/Sparkle render as delicate glints instead of
// bulky plus-signs at small sizes. Kept low-opacity and sparse (4 per screen)
// since this sits behind a question headline, not a full marketing lockup.
function HeroStars() {
  return (
    <div className="absolute inset-x-0 top-0 h-36 overflow-hidden pointer-events-none" aria-hidden>
      <Sparkle
        className="absolute top-4 left-10 text-accent-pink/50 fill-current"
        size={10}
        stroke="none"
        style={{ filter: "drop-shadow(0 0 3px rgba(255,20,147,0.6))" }}
      />
      <Star
        className="absolute top-11 right-14 text-amber-300/50 fill-current"
        size={9}
        stroke="none"
        style={{ filter: "drop-shadow(0 0 3px rgba(253,224,71,0.6))" }}
      />
      <Sparkle
        className="absolute top-24 left-1/4 text-accent-pink/40 fill-current"
        size={8}
        stroke="none"
        style={{ filter: "drop-shadow(0 0 2px rgba(255,20,147,0.5))" }}
      />
      <Star
        className="absolute top-2 right-1/3 text-amber-300/40 fill-current"
        size={7}
        stroke="none"
        style={{ filter: "drop-shadow(0 0 2px rgba(253,224,71,0.5))" }}
      />
    </div>
  );
}

// Shared, self-contained "static questions" onboarding: activity interests,
// music taste, price comfort zone. Mounted in two places — inside the full
// signup narrative (OnboardingFlow) and standalone as a one-time gate before
// the Smart Picker for existing users who never completed it — so it tracks
// its own local 3-screen progress regardless of where it's embedded.
export default function StaticPreferenceOnboarding({ onComplete }: Props) {
  const [screen, setScreen] = useState<Screen>("activity");
  const [activityInterests, setActivityInterests] = useState<string[]>([]);
  const [musicPrefs, setMusicPrefs] = useState<string[]>([]);
  const [priceLevels, setPriceLevels] = useState<number[]>([]);

  function toggleActivity(opt: string) {
    setActivityInterests((prev) => (prev.includes(opt) ? prev.filter((o) => o !== opt) : [...prev, opt]));
  }

  function toggleMusic(opt: string) {
    setMusicPrefs((prev) => (prev.includes(opt) ? prev.filter((o) => o !== opt) : [...prev, opt]));
  }

  function toggleBudget(value: number) {
    setPriceLevels((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  }

  // Skipping still counts as "asked once" — finalize immediately with
  // whatever was picked so far rather than looping back or blocking.
  function finish(overrides?: Partial<StaticPreferenceAnswers>) {
    onComplete({
      activityInterests,
      musicPrefs,
      priceLevels,
      ...overrides,
    });
  }

  if (screen === "activity") {
    return (
      <main className="relative flex flex-col justify-between min-h-[calc(100dvh_-_var(--nav-space,0px))] px-6 pt-24 pb-10">
        <SkipCorner onClick={() => finish()} />
        <HeroStars />
        <div>
          <OnboardingProgress step={1} total={TOTAL_SCREENS} />
          <h2 className="relative z-10 font-script text-neon-pink text-4xl sm:text-[40px] leading-tight">
            What&apos;s your vibe?
          </h2>
          <p className="mt-2 text-sm text-muted">Pick a few. We&apos;ll do the rest.</p>

          <div className="mt-6 flex flex-wrap gap-3">
            {ACTIVITY_OPTIONS.map((opt, i) => {
              const Icon = ACTIVITY_ICONS[i];
              const isOn = activityInterests.includes(opt);
              return (
                <button
                  key={opt}
                  onClick={() => toggleActivity(opt)}
                  className={`px-4 py-3 rounded-2xl flex items-center gap-2 text-sm font-semibold transition-all active:scale-95 ${
                    isOn ? "bg-accent text-black animate-cardPop shadow-[0_0_16px_rgb(var(--green)/0.35)]" : "bg-transparent text-white border border-line"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{ACTIVITY_OPTION_LABELS[opt] ?? opt}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <PrimaryButton onClick={() => setScreen("music")}>Lock It In</PrimaryButton>
        </div>
      </main>
    );
  }

  if (screen === "music") {
    return (
      <main className="relative flex flex-col justify-between min-h-[calc(100dvh_-_var(--nav-space,0px))] px-6 pt-24 pb-10">
        <SkipCorner onClick={() => finish()} />
        <HeroStars />
        <div>
          <OnboardingProgress step={2} total={TOTAL_SCREENS} />
          <h2 className="relative z-10 font-script text-neon-green text-4xl sm:text-[40px] leading-tight">
            What&apos;s the soundtrack?
          </h2>
          <p className="mt-2 text-sm text-muted">Pick your genres. We&apos;ll match the room.</p>

          <div className="mt-6 flex flex-wrap gap-3">
            {MUSIC_OPTIONS.map((opt) => {
              const isOn = musicPrefs.includes(opt);
              return (
                <button
                  key={opt}
                  onClick={() => toggleMusic(opt)}
                  className={`px-4 py-3 rounded-2xl text-sm font-semibold transition-all active:scale-95 ${
                    isOn ? "bg-accent text-black animate-cardPop shadow-[0_0_16px_rgb(var(--green)/0.35)]" : "bg-transparent text-white border border-line"
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-6">
          <PrimaryButton onClick={() => setScreen("price")}>Lock It In</PrimaryButton>
        </div>
      </main>
    );
  }

  // screen === "price"
  return (
    <main className="relative flex flex-col justify-between min-h-[calc(100dvh_-_var(--nav-space,0px))] px-6 pt-24 pb-10">
      <SkipCorner onClick={() => finish()} />
      <HeroStars />
      <div>
        <OnboardingProgress step={3} total={TOTAL_SCREENS} />
        <h2 className="relative z-10 font-script text-neon-pink text-4xl sm:text-[40px] leading-tight">
          What&apos;s tonight worth to you?
        </h2>
        <p className="mt-2 text-sm text-muted">So we don&apos;t send you somewhere that blows your night.</p>

        <div className="mt-6 flex flex-col gap-3">
          {BUDGET_OPTIONS.map((opt) => {
            const isOn = priceLevels.includes(opt.value);
            return (
              <button
                key={opt.value}
                onClick={() => toggleBudget(opt.value)}
                className={`w-full px-5 py-4 rounded-2xl flex items-center justify-between transition-all active:scale-[0.98] ${
                  isOn ? "bg-accent animate-cardPop shadow-[0_0_16px_rgb(var(--green)/0.35)]" : "bg-transparent border border-line"
                }`}
              >
                <span className={`font-display font-bold text-lg ${isOn ? "text-black" : "text-accent"}`}>
                  {opt.label}
                </span>
                <span className={`text-sm font-medium ${isOn ? "text-black" : "text-white"}`}>
                  {BUDGET_DESCRIPTIONS[opt.value]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <PrimaryButton onClick={() => finish()}>Lock It In</PrimaryButton>
      </div>
    </main>
  );
}
