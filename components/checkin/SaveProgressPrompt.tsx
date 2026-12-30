"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import SaveAuthModal from "@/components/SaveAuthModal";
import { track } from "@/lib/analytics";

interface Props {
  /** Points from the check-in that just posted (0 for an update). */
  points: number;
  onDone: () => void;
}

/**
 * After a check-in made without an account: offer to keep the Scout progress
 * by adding an email. Linking keeps the same user id (lib/emailOtp), so the
 * check-in and points carry over. One tap to dismiss; never blocks anything.
 */
export default function SaveProgressPrompt({ points, onDone }: Props) {
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    track("save_progress_shown", { points });
  }, [points]);

  function dismiss() {
    track("save_progress_dismissed", { points });
    onDone();
  }

  return (
    <>
      {/* Hidden while the email window is open: it would cover "Verify & Save". */}
      {!authOpen && (
        <div
          className="fixed inset-x-0 z-[58] px-gutter animate-sheetUp"
          style={{ bottom: "calc(var(--nav-space, 0px) + 12px)" }}
          role="dialog"
          aria-label="You're in the running for $25"
        >
          <div className="mx-auto max-w-md rounded-card border border-line bg-surface-2 p-4 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] font-bold">You&rsquo;re in the running for $25</p>
                <p className="mt-0.5 text-meta text-muted">
                  Add your email so we can reach you if you win &mdash; and keep your Scout points.{" "}
                  {/* New tab: leaving the page would close this prompt. */}
                  <a href="/rules" target="_blank" rel="noopener" className="font-semibold text-foreground underline underline-offset-2">
                    Rules
                  </a>
                </p>
              </div>
              <button
                type="button"
                onClick={dismiss}
                aria-label="Not now"
                className="-mr-2 -mt-2 w-11 h-11 shrink-0 flex items-center justify-center text-muted"
              >
                <X size={18} aria-hidden />
              </button>
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="flex-1 h-11 rounded-full bg-accent text-black text-[15px] font-bold active:scale-[0.98] transition-transform"
              >
                Save with email
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="h-11 px-4 rounded-full border border-line text-muted text-[14px] font-semibold"
              >
                Not now
              </button>
            </div>
          </div>
        </div>
      )}

      {authOpen && (
        <SaveAuthModal
          onClose={() => setAuthOpen(false)}
          onAuthed={() => {
            track("save_progress_linked", { points });
            setAuthOpen(false);
            onDone();
          }}
          title="Add your email to enter"
          subtitle="We'll send a 6-digit code. No password — your check-ins and points stay with you."
        />
      )}
    </>
  );
}
