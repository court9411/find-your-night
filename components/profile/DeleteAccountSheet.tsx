"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { resetAnalytics, track } from "@/lib/analytics";

const CONFIRM_WORD = "DELETE";

/** Quiet "Delete account" link → confirmation sheet → type DELETE → gone. */
export default function DeleteAccountSheet() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmed = typed.trim() === CONFIRM_WORD;

  function close() {
    if (deleting) return;
    setOpen(false);
    setTyped("");
    setError(null);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, deleting]);

  async function handleDelete() {
    if (!confirmed || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch("/api/account/delete", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Couldn't delete your account. Try again.");

      // Server already cleared the session cookies; this clears the browser
      // client's in-memory session without a network call to a deleted user.
      try {
        await createClient().auth.signOut({ scope: "local" });
      } catch {}
      // Unlink from the identified PostHog person first, so the event carries
      // no user id or email.
      resetAnalytics();
      track("account_deleted");

      router.replace("/results?deleted=1");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete your account. Try again.");
      setDeleting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-center h-11 px-4 text-meta text-crowd-packed/80 underline underline-offset-4 active:opacity-70"
      >
        Delete account
      </button>

      {open && (
        <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true" aria-labelledby="delete-account-title">
          <button type="button" aria-label="Close" onClick={close} className="absolute inset-0 bg-black/60" />
          <div
            className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-sheet bg-surface border-t border-line px-gutter pt-2 animate-sheetUp"
            style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom))" }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" aria-hidden />
            <div className="flex items-start justify-between gap-3">
              <h2 id="delete-account-title" className="text-section">
                Delete your account?
              </h2>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="w-11 h-11 -mr-2 -mt-2 shrink-0 flex items-center justify-center rounded-full text-muted active:opacity-70"
              >
                <X size={20} aria-hidden />
              </button>
            </div>

            <ul className="mt-2 flex flex-col gap-2 text-[15px] text-muted list-disc pl-5">
              <li>
                Your saves, points, badges and night history are <span className="text-foreground">permanently deleted</span>.
                This can&apos;t be undone.
              </li>
              <li>
                Past check-ins stay only as anonymous crowd data. Your photos and notes are removed, and nothing links them
                back to you.
              </li>
            </ul>

            <label className="mt-5 block text-meta text-muted" htmlFor="delete-confirm">
              Type <span className="font-bold text-foreground">{CONFIRM_WORD}</span> to confirm
            </label>
            <input
              id="delete-confirm"
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              disabled={deleting}
              className="mt-1.5 w-full h-12 rounded-card bg-surface-2 border border-line px-3 text-base outline-none focus:border-foreground/50"
            />

            {error && (
              <p role="alert" className="mt-2 text-[14px] text-crowd-packed">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleDelete}
              disabled={!confirmed || deleting}
              className="mt-4 w-full h-12 rounded-full bg-crowd-packed text-white text-[15px] font-bold active:scale-[0.98] transition-transform disabled:opacity-40"
            >
              {deleting ? "Deleting…" : "Delete my account"}
            </button>
            <button
              type="button"
              onClick={close}
              disabled={deleting}
              className="mt-2 w-full h-11 text-[15px] font-semibold text-foreground active:opacity-70 disabled:opacity-40"
            >
              Keep my account
            </button>
          </div>
        </div>
      )}
    </>
  );
}
