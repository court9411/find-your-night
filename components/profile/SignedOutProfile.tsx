import Link from "next/link";
import { Heart, Mail, Trophy, SlidersHorizontal } from "lucide-react";
import Tag from "@/components/ui/Tag";
import HostingCard from "@/components/profile/HostingCard";
import { LEVELS } from "@/lib/scoutProgress";
import { CHECKIN_POINTS } from "@/lib/checkinPoints";
import LegalLinks from "@/components/legal/LegalLinks";

/**
 * Signed-out You tab: show what an account gets you, then sign in or keep
 * browsing as a guest. Preview cards are illustrative, not anyone's data.
 * Auth today is email one-time code only (Apple/Google need Supabase
 * provider setup first — flagged).
 */
export default function SignedOutProfile({ guestScout = false }: { guestScout?: boolean }) {
  return (
    <main className="min-h-screen max-w-md mx-auto px-gutter pt-[calc(env(safe-area-inset-top)+20px)] pb-8">
      {guestScout ? (
        <>
          {/* Checked in without an account (anonymous sign-in). */}
          <h1 className="text-title text-foreground">Save your progress</h1>
          <p className="mt-1 text-[15px] text-muted">
            You&apos;ve checked in as a guest. Add your email to keep your points and Scout tier, save spots, and use
            them on any phone.
          </p>
        </>
      ) : (
        <>
          <h1 className="text-title text-foreground">Make it yours</h1>
          <p className="mt-1 text-[15px] text-muted">
            Save spots, earn points for telling the city what it&apos;s like out there, and get picks that fit your taste.
          </p>
        </>
      )}

      <div className="mt-5 flex flex-col gap-3">
        <PreviewCard icon={<Heart size={18} aria-hidden="true" />} title="Saved spots" body="A shortlist for tonight and the weekend, on every device.">
          <ul className="mt-3 flex flex-col gap-2" aria-hidden="true">
            {["Friday: rooftop drinks", "Saturday: that new taco spot"].map((t) => (
              <li key={t} className="flex items-center gap-2.5">
                <span className="h-9 w-9 shrink-0 rounded-thumb bg-gradient-to-br from-[#3b0f4f] via-[#7a1f6a] to-[#1b1340]" />
                <span className="text-meta text-foreground/80">{t}</span>
                <Heart size={14} className="ml-auto text-muted" />
              </li>
            ))}
          </ul>
        </PreviewCard>

        <PreviewCard icon={<Trophy size={18} aria-hidden="true" />} title="Points & level" body={`+${CHECKIN_POINTS} every night you check in and report the crowd.`}>
          <div className="mt-3" aria-hidden="true">
            <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
              <div className="h-full w-3/5 rounded-full bg-accent/70" />
            </div>
            <p className="mt-2 text-[12px] font-semibold text-muted">{LEVELS.map((l) => l.name).join("  →  ")}</p>
          </div>
        </PreviewCard>

        <PreviewCard icon={<SlidersHorizontal size={18} aria-hidden="true" />} title="Your taste" body="Tell us your vibe once. Tonight's picks get sharper every time you go out.">
          <div className="mt-3 flex flex-wrap gap-1.5" aria-hidden="true">
            {["Hip-Hop / Rap", "Late Night", "Rooftops", "$$"].map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </div>
        </PreviewCard>
      </div>

      <div className="mt-6 flex flex-col gap-2">
        <Link
          href="/login"
          className="flex h-12 items-center justify-center gap-2 rounded-full bg-accent text-black text-[15px] font-bold active:scale-[0.98] transition-transform"
        >
          <Mail size={18} aria-hidden="true" />
          {guestScout ? "Save with email" : "Sign in with email"}
        </Link>
        <p className="text-center text-meta text-muted">We&apos;ll email you a 6-digit code. No password.</p>
        <Link
          href="/results"
          className="mt-1 flex h-12 items-center justify-center rounded-full border border-line text-[15px] font-semibold text-foreground active:scale-[0.98] transition-transform"
        >
          Continue as guest
        </Link>
      </div>

      <div className="mt-8">
        <HostingCard />
      </div>

      <LegalLinks className="mt-6" />
    </main>
  );
}

function PreviewCard({ icon, title, body, children }: { icon: React.ReactNode; title: string; body: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card bg-surface border border-line p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-background border border-line text-foreground">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className="text-card-title text-foreground">{title}</h2>
          <p className="mt-0.5 text-meta text-muted">{body}</p>
        </div>
      </div>
      {children}
    </section>
  );
}
