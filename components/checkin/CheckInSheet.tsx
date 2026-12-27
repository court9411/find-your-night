"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Camera, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLocation } from "@/lib/useLocation";
import { usePhotoCapture } from "@/lib/usePhotoCapture";
import { compressImage } from "@/lib/imageCompression";
import { track } from "@/lib/analytics";
import { firstTouchUtm } from "@/lib/campaign";
import { CHECKIN_MUSIC_TAGS, CROWD_LEVEL_OPTIONS, CrowdLevel, crowdLevelLabel, crowdLevelPinColor } from "@/lib/checkin";
import { CHECKIN_POINTS } from "@/lib/checkinPoints";
import { CheckinPosted } from "@/lib/checkinPrompt";
import type { CheckinContext } from "@/lib/checkinContext";
import Chip from "@/components/ui/Chip";
import SaveAuthModal from "@/components/SaveAuthModal";
import { isAnonymousUser } from "@/lib/authUser";
import LegalNotice from "@/components/legal/LegalNotice";

interface Props {
  venue: { id: string; name: string };
  onClose: () => void;
  onPosted: (result: CheckinPosted) => void;
}

const COVER_OPTIONS = [0, 5, 10, 15, 20];
const LINE_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "No line" },
  { value: 10, label: "~10 min" },
  { value: 20, label: "~20 min" },
  { value: 30, label: "30+ min" },
];

function minutesUntil(iso: string | null | undefined): number {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 60000));
}

/**
 * "How's [Venue]?" — one big tap for the crowd, optional one-tap extras
 * (cover, line, music) pre-filled from tonight's last report, then post.
 * Location is re-read on submit; the server only accepts check-ins within
 * 75m of the venue, which is also what makes points legit.
 */
export default function CheckInSheet({ venue, onClose, onPosted }: Props) {
  const location = useLocation();
  const photo = usePhotoCapture();

  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [context, setContext] = useState<CheckinContext | null>(null);
  const [prefilled, setPrefilled] = useState(false);

  const [crowdLevel, setCrowdLevel] = useState<CrowdLevel | null>(null);
  const [cover, setCover] = useState<number | null>(null);
  const [wait, setWait] = useState<number | null>(null);
  const [music, setMusic] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  // Admin-only: post a test check-in (is_seed) — no location check, no
  // limits, no points, purgeable. The server re-verifies is_admin.
  const [seedMode, setSeedMode] = useState(false);
  const [error, setError] = useState("");
  const [, setTick] = useState(0);

  useEffect(() => {
    track("checkin_started", { venue_id: venue.id, path: window.location.pathname });
  }, [venue.id]);

  useEffect(() => {
    let cancelled = false;
    createClient()
      .auth.getUser()
      .then(({ data: { user } }) => {
        if (cancelled) return;
        setUserId(user?.id ?? null);
        setIsAnonymous(isAnonymousUser(user));
      });
    fetch(`/api/checkins/context?venueId=${venue.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CheckinContext | null) => {
        if (cancelled || !data) return;
        setContext(data);
        if (data.myReport?.crowdLevel) setCrowdLevel(data.myReport.crowdLevel);
        const last = data.lastReport;
        if (last) {
          if (last.coverAmount != null) setCover(last.coverAmount);
          if (last.waitMinutes != null) setWait(last.waitMinutes);
          if (last.musicTags.length) setMusic(last.musicTags.filter((t) => CHECKIN_MUSIC_TAGS.includes(t)));
          setPrefilled(last.coverAmount != null || last.waitMinutes != null || last.musicTags.length > 0);
        }
      })
      .catch(() => {});
    // Keeps the "update in N min" countdown current.
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [venue.id]);

  const isAdmin = context?.isAdmin === true;
  const coolingMinutes = seedMode ? 0 : minutesUntil(context?.canUpdateAt);
  const isUpdate = !!context?.myReport;
  const coverOptions = cover != null && !COVER_OPTIONS.includes(cover) ? [...COVER_OPTIONS, cover].sort((a, b) => a - b) : COVER_OPTIONS;
  const lineOptions =
    wait != null && !LINE_OPTIONS.some((o) => o.value === wait)
      ? [...LINE_OPTIONS, { value: wait, label: `~${wait} min` }].sort((a, b) => a.value - b.value)
      : LINE_OPTIONS;

  async function doSubmit(anonymous = isAnonymous) {
    if (!crowdLevel) return;
    setSubmitting(true);
    setError("");
    try {
      // Test check-ins skip the location check entirely.
      const coords = seedMode ? null : await location.request();
      let photoPayload: { base64: string; mimeType: string } | undefined;
      if (photo.file) photoPayload = await compressImage(photo.file);

      const res = await fetch("/api/checkins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueId: venue.id,
          crowdLevel,
          waitMinutes: wait,
          coverAmount: cover,
          musicTags: music,
          checkinLat: coords?.lat,
          checkinLng: coords?.lng,
          photo: photoPayload,
          seed: seedMode || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Check-in failed");

      track("checkin_completed", {
        venue_id: venue.id,
        // venues has no slug column; the name makes PostHog breakdowns readable.
        venue_name: venue.name,
        is_anonymous: anonymous,
        // How this tab session arrived (e.g. NYE card vs bar tent + venue),
        // independent of PostHog's person merging on anonymous sign-in.
        ...firstTouchUtm(),
        crowd_level: crowdLevel,
        points: typeof data.pointsAwarded === "number" ? data.pointsAwarded : 0,
        is_update: isUpdate,
        has_photo: !!photoPayload,
        seed: seedMode,
      });
      onPosted({
        venueId: venue.id,
        crowdLevel,
        pointsAwarded: typeof data.pointsAwarded === "number" ? data.pointsAwarded : 0,
        coverAmount: cover,
        musicTags: music,
        seed: seedMode,
        anonymous,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit() {
    if (submitting || !crowdLevel || coolingMinutes > 0) return;
    if (!userId) {
      // No account needed to check in ("10 seconds, no signup"): sign in
      // anonymously only now, on the tap — never on page load — so casual
      // visitors don't each mint an account. The email prompt is only the
      // fallback if anonymous sign-in fails (e.g. rate-limited).
      setSubmitting(true);
      const { data, error: anonError } = await createClient().auth.signInAnonymously();
      if (anonError || !data.user) {
        setSubmitting(false);
        track("checkin_anon_signin_failed", { venue_id: venue.id, error: anonError?.message ?? "no user" });
        setShowAuthModal(true);
        return;
      }
      setUserId(data.user.id);
      setIsAnonymous(true);
      doSubmit(true);
      return;
    }
    doSubmit();
  }

  function handleAuthed(user: User) {
    setUserId(user.id);
    setIsAnonymous(false);
    setShowAuthModal(false);
    doSubmit(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label={`Check in at ${venue.name}`}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/60" />
      <div className="relative max-h-[92dvh] overflow-y-auto rounded-t-sheet bg-surface border-t border-line px-gutter pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" aria-hidden />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-title leading-tight">How&apos;s {venue.name}?</h2>
            <p className="mt-1 text-meta text-muted">
              {seedMode
                ? "Test check-in — marked as seed, no points, no location check."
                : isUpdate
                  ? "Updating your report — points already earned here tonight."
                  : `+${CHECKIN_POINTS} pts for your first check-in here tonight.`}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 w-11 h-11 flex items-center justify-center text-muted shrink-0">
            <X size={20} aria-hidden />
          </button>
        </div>

        {isAdmin && (
          <label
            className={`mt-3 flex min-h-[44px] items-center justify-between gap-3 rounded-card border border-dashed px-3 py-2 ${
              seedMode ? "border-crowd-busy bg-crowd-busy/10" : "border-line"
            }`}
          >
            <span className="min-w-0">
              <span className="block text-[14px] font-bold">Admin: test check-in</span>
              <span className="block text-meta text-muted">Saved as is_seed so you can purge it later. Admins only.</span>
            </span>
            <input
              type="checkbox"
              checked={seedMode}
              onChange={(e) => setSeedMode(e.target.checked)}
              className="h-5 w-5 shrink-0 accent-[#FF9F1C]"
            />
          </label>
        )}

        {/* Crowd — the one required answer */}
        <div className="mt-4 grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Crowd">
          {CROWD_LEVEL_OPTIONS.map((opt) => {
            const active = crowdLevel === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setCrowdLevel(opt.value)}
                className={`h-16 rounded-card border flex items-center gap-3 px-4 text-left transition-colors active:scale-[0.98] ${
                  active ? "bg-surface-2 border-foreground" : "bg-surface-2/50 border-line"
                }`}
              >
                <span className="w-4 h-4 rounded-full shrink-0" style={{ background: crowdLevelPinColor(opt.value) }} aria-hidden />
                <span className="text-[17px] font-bold">{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Optional one-tap extras */}
        <div className="mt-4 flex flex-col gap-3">
          {prefilled && <p className="text-meta text-muted">Pre-filled from tonight&apos;s last report — tap to change.</p>}

          <ChipRow label="Cover">
            {coverOptions.map((c) => (
              <Chip key={c} active={cover === c} onClick={() => setCover(cover === c ? null : c)}>
                {c === 0 ? "No cover" : `$${c}`}
              </Chip>
            ))}
          </ChipRow>

          <ChipRow label="Line">
            {lineOptions.map((o) => (
              <Chip key={o.value} active={wait === o.value} onClick={() => setWait(wait === o.value ? null : o.value)}>
                {o.label}
              </Chip>
            ))}
          </ChipRow>

          <ChipRow label="Music">
            {CHECKIN_MUSIC_TAGS.map((tag) => (
              <Chip
                key={tag}
                active={music.includes(tag)}
                onClick={() => setMusic((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]))}
              >
                {tag}
              </Chip>
            ))}
          </ChipRow>

          <div>
            <input {...photo.inputProps} />
            {photo.previewUrl ? (
              <div className="relative w-full h-36 rounded-card overflow-hidden bg-black/30">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.previewUrl} alt="" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={photo.clear}
                  aria-label="Remove photo"
                  className="absolute top-1 right-1 w-11 h-11 flex items-center justify-center text-white"
                >
                  <span className="w-8 h-8 rounded-full bg-black/70 flex items-center justify-center">
                    <X size={16} aria-hidden />
                  </span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={photo.open}
                className="h-11 px-4 rounded-full border border-line text-muted text-[14px] font-semibold flex items-center gap-2 active:opacity-70"
              >
                <Camera size={16} aria-hidden /> Add a photo (optional)
              </button>
            )}
          </div>
        </div>

        {(error || location.error) && <p className="mt-4 text-[14px] text-crowd-packed">{error || location.error}</p>}

        {coolingMinutes > 0 && context?.myReport?.crowdLevel && (
          <p className="mt-4 text-meta text-muted">
            You reported {crowdLevelLabel(context.myReport.crowdLevel)} — you can update in {coolingMinutes} min.
          </p>
        )}

        {/* Consent sits above the button: nobody reaches "Post check-in" without passing it. */}
        {!seedMode && <LegalNotice className="mt-3" />}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting || !crowdLevel || coolingMinutes > 0}
          className={`${seedMode ? "mt-4" : "mt-2"} w-full h-[52px] rounded-full bg-accent hover:bg-accent-hover text-black text-[17px] font-bold active:scale-[0.98] transition-transform disabled:opacity-40`}
        >
          {submitting
            ? "Posting…"
            : seedMode
              ? "Post test check-in"
              : coolingMinutes > 0
                ? `Update in ${coolingMinutes} min`
                : isUpdate
                  ? "Update report"
                  : "Post check-in"}
        </button>
        <p className="mt-2 text-center text-meta text-muted">
          We check your location once to confirm you&apos;re here. It&apos;s never shown to anyone.
        </p>
      </div>

      {showAuthModal && (
        <SaveAuthModal
          onClose={() => setShowAuthModal(false)}
          onAuthed={handleAuthed}
          title="Enter your email to check in"
          subtitle="We'll send a 6-digit code. No password needed — it's how your points and Scout tier add up."
        />
      )}
    </div>
  );
}

function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
