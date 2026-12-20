"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { confirmEmailLinked } from "@/lib/emailOtp";

/**
 * Shown on the code step when an anonymous user is linking an email: the
 * confirmation email has a link (see lib/emailOtp). Checks again whenever the
 * person comes back to the tab, and on the button.
 */
export default function LinkConfirmPanel({
  email,
  onLinked,
  onLater,
}: {
  email: string;
  onLinked: (user: User) => void;
  /** Close without confirming. Nothing breaks: they stay an anonymous user and can keep checking in. */
  onLater?: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const [notYet, setNotYet] = useState(false);

  async function check(manual: boolean) {
    setChecking(true);
    const user = await confirmEmailLinked(createClient());
    setChecking(false);
    if (user) onLinked(user);
    else if (manual) setNotYet(true);
  }

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") check(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-card-border bg-white/[0.04] px-4 py-3">
      <p className="text-[15px] font-bold text-white">Check your email to lock in your progress</p>
      <p className="text-sm">
        Tap the <span className="font-semibold">Confirm</span> link we sent to{" "}
        <span className="font-semibold text-white break-all">{email}</span>. Until then you&apos;re still checked in
        as a guest, and your points are safe on this phone.
      </p>
      <button
        type="button"
        onClick={() => check(true)}
        disabled={checking}
        className="h-11 rounded-full border border-card-border text-sm font-semibold disabled:opacity-50"
      >
        {checking ? "Checking…" : "I've confirmed my email"}
      </button>
      {notYet && <p className="text-xs text-muted">Not confirmed yet. Tap the link in the email first.</p>}
      {onLater && (
        <button type="button" onClick={onLater} className="h-11 text-sm text-muted underline underline-offset-4">
          I&apos;ll do it later
        </button>
      )}
      <p className="text-xs text-muted">If the email shows a 6-digit code instead, enter it below.</p>
    </div>
  );
}
