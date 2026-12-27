"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { UserProfile } from "@/lib/userProfile";
import type { ProfileOverview } from "@/lib/profileData";
import { ONBOARD_PREFS_KEY } from "@/components/OnboardingFlow";
import { getAnonId } from "@/lib/anon";
import { formatIdentityName, initialsFromName } from "@/lib/supabase/identity";
import TasteSummaryCard from "@/components/TasteSummaryCard";
import ProfileIdentityForm from "@/components/profile/ProfileIdentityForm";
import SignedOutProfile from "@/components/profile/SignedOutProfile";
import LevelCard from "@/components/profile/LevelCard";
import BadgeGrid from "@/components/profile/BadgeGrid";
import HowWasItList from "@/components/profile/HowWasItList";
import HostingCard from "@/components/profile/HostingCard";
import DeleteAccountSheet from "@/components/profile/DeleteAccountSheet";
import { GoingList, NightHistoryList, SavedSpotsList } from "@/components/profile/ProfileLists";
import { isAccountUser, isAnonymousUser } from "@/lib/authUser";
import LegalLinks from "@/components/legal/LegalLinks";

export default function ProfilePage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isGuestScout, setIsGuestScout] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [overview, setOverview] = useState<ProfileOverview | null>(null);
  const [overviewFailed, setOverviewFailed] = useState(false);
  const [editingIdentity, setEditingIdentity] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/profile/overview", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      setOverview(await res.json());
      setOverviewFailed(false);
    } catch {
      setOverviewFailed(true);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (cancelled) return;
      setIsGuestScout(isAnonymousUser(user));
      setAuthChecked(true);

      // Anonymous (checked in without an account) = logged out here, with a
      // "Save your progress" prompt instead of an empty profile.
      if (!isAccountUser(user)) return;
      setUserId(user.id);
      setEmail(user.email ?? null);
      loadOverview();

      // Persist anon_id on the profile so pre-auth scoring signals (RPC
      // calls made before login) can be linked to this account server-side.
      // PostHog's own anon->user linking happens separately, in PostHogProvider.
      const anonId = typeof window !== "undefined" ? getAnonId() : null;

      const profileRes = await fetch("/api/profile");
      if (cancelled || !profileRes.ok) return;
      const { profile: loadedProfile }: { profile: UserProfile | null } = await profileRes.json();
      if (!loadedProfile) return;
      setProfile(loadedProfile);

      // Merge anon-era data: link anon_id, and adopt onboarding-collected
      // interests only if the user hasn't set real ones yet — never
      // clobber an existing profile's preferences.
      const patchBody: { anon_id?: string; activity_interests?: string[]; price_levels?: number[] } = {};
      if (anonId && !loadedProfile.anon_id) {
        patchBody.anon_id = anonId;
      }
      try {
        const raw = localStorage.getItem(ONBOARD_PREFS_KEY);
        const onboardPrefs: { activity_interests?: string[]; price_levels?: number[] } | null = raw
          ? JSON.parse(raw)
          : null;
        if (
          (loadedProfile.activity_interests ?? []).length === 0 &&
          onboardPrefs?.activity_interests &&
          onboardPrefs.activity_interests.length > 0
        ) {
          patchBody.activity_interests = onboardPrefs.activity_interests;
        }
        if (
          (loadedProfile.price_levels ?? []).length === 0 &&
          onboardPrefs?.price_levels &&
          onboardPrefs.price_levels.length > 0
        ) {
          patchBody.price_levels = onboardPrefs.price_levels;
        }
      } catch {}
      if (Object.keys(patchBody).length > 0) {
        fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patchBody),
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (!cancelled && data?.profile) setProfile(data.profile);
          })
          .catch(() => {});
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [loadOverview]);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
  }

  function handleVisitResolved(eventId: string) {
    // Drop it right away, then refresh so history / badges catch up.
    setOverview((o) => (o ? { ...o, howWasIt: o.howWasIt.filter((v) => v.id !== eventId) } : o));
    loadOverview();
  }

  if (!authChecked) {
    return (
      <main className="flex flex-col items-center justify-center min-h-[calc(100dvh_-_var(--nav-space,0px))] px-6">
        <div className="w-8 h-8 rounded-full border-2 border-accent border-t-transparent animate-spin" />
      </main>
    );
  }

  if (!userId) return <SignedOutProfile guestScout={isGuestScout} />;

  const name = formatIdentityName(profile?.display_name, "");
  const earnedBadges = overview?.badges.filter((b) => b.earned).length ?? 0;

  return (
    <main className="min-h-screen max-w-md mx-auto px-gutter pt-[calc(env(safe-area-inset-top)+20px)] pb-8 flex flex-col gap-6">
      {/* Identity */}
      <header className="flex items-center gap-3">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-2 border border-line text-card-title text-foreground">
          {profile?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
          ) : (
            initialsFromName(name || email)
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-section text-foreground truncate">{name || "You"}</h1>
          {email && <p className="text-meta text-muted truncate">{email}</p>}
        </div>
        <button
          type="button"
          onClick={() => setEditingIdentity((v) => !v)}
          className="h-11 px-3 text-meta font-semibold text-foreground underline underline-offset-4 active:opacity-70"
        >
          {editingIdentity ? "Done" : name ? "Edit" : "Add name"}
        </button>
      </header>

      {editingIdentity && (
        <ProfileIdentityForm
          userId={userId}
          initialDisplayName={profile?.display_name}
          initialAvatarUrl={profile?.avatar_url}
          context="profile"
          onSaved={({ displayName, avatarUrl }) => {
            setProfile((current) => (current ? { ...current, display_name: displayName, avatar_url: avatarUrl } : current));
            setEditingIdentity(false);
          }}
        />
      )}

      {overview ? (
        <>
          <LevelCard
            points={overview.points}
            checkinCount={overview.checkinCount}
            ratedNights={overview.ratedNights}
            badgesEarned={earnedBadges}
          />

          {overview.howWasIt.length > 0 && (
            <Section title="How was it?" subtitle="Rate last night. It sharpens everyone's picks.">
              <HowWasItList visits={overview.howWasIt} onResolved={handleVisitResolved} />
            </Section>
          )}

          <Section title="Going" subtitle="Events you've saved">
            <GoingList items={overview.going} />
          </Section>

          <Section title="Saved spots">
            <SavedSpotsList items={overview.savedSpots} />
          </Section>

          <Section title="Badges">
            <BadgeGrid badges={overview.badges} />
          </Section>
        </>
      ) : overviewFailed ? (
        <div className="rounded-card bg-surface border border-line p-4">
          <p className="text-meta text-muted">Couldn&apos;t load your points and saves.</p>
          <button
            type="button"
            onClick={loadOverview}
            className="mt-2 h-11 text-[14px] font-semibold text-foreground underline underline-offset-4"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3" aria-hidden="true">
          <div className="h-56 rounded-card bg-surface animate-pulse" />
          <div className="h-32 rounded-card bg-surface animate-pulse" />
        </div>
      )}

      {profile ? (
        <TasteSummaryCard
          vibePrefs={profile.vibe_prefs ?? []}
          musicPrefs={profile.music_prefs ?? []}
          priceLevels={profile.price_levels ?? []}
          activityInterests={profile.activity_interests ?? []}
        />
      ) : (
        <div className="h-24 rounded-card bg-surface animate-pulse" aria-hidden="true" />
      )}

      {overview && overview.history.length > 0 && (
        <Section title="Night history">
          <NightHistoryList items={overview.history} />
        </Section>
      )}

      <HostingCard />

      <button
        type="button"
        onClick={handleSignOut}
        className="self-center h-11 px-4 text-meta text-muted underline underline-offset-4 active:opacity-70"
      >
        Sign out
      </button>

      <DeleteAccountSheet />

      <LegalLinks />
    </main>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-section text-foreground">{title}</h2>
      {subtitle && <p className="text-meta text-muted">{subtitle}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}
