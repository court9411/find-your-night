"use client";

import { useEffect, useState } from "react";
import { Flag, X } from "lucide-react";
import Toast from "@/components/ui/Toast";
import { getAnonId } from "@/lib/anon";
import { REPORT_DETAILS_MAX, REPORT_REASONS, ReportReason } from "@/lib/eventReports";

interface Props {
  eventId: string;
  eventName: string;
}

/** "Report" → pick a reason → flagged for review in /admin. */
export default function ReportEventButton({ eventId, eventName }: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function send() {
    if (!reason || sending) return;
    setSending(true);
    setError(null);
    let anonId: string | null = null;
    try {
      anonId = getAnonId();
    } catch {}
    try {
      const res = await fetch(`/api/events/${eventId}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, details, anonId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't send the report.");
      setOpen(false);
      setReason(null);
      setDetails("");
      setToast(data.duplicate ? "You already reported this — we're on it" : "Thanks — we'll take a look");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the report.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-11 inline-flex items-center gap-1.5 text-meta text-muted active:opacity-70"
      >
        <Flag size={14} aria-hidden />
        Report
      </button>

      {open && (
        <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true" aria-label="Report this event">
          <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/60" />
          <div
            className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-sheet bg-surface border-t border-line px-gutter pt-2 animate-sheetUp"
            style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom))" }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" aria-hidden />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-section">Report this event</h2>
                <p className="text-meta text-muted truncate">{eventName}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="w-11 h-11 -mr-2 shrink-0 flex items-center justify-center rounded-full text-muted active:opacity-70"
              >
                <X size={20} aria-hidden />
              </button>
            </div>

            <div className="mt-3 flex flex-col gap-2" role="radiogroup" aria-label="What's wrong?">
              {REPORT_REASONS.map((r) => {
                const on = reason === r.value;
                return (
                  <button
                    key={r.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setReason(r.value)}
                    className={`min-h-[48px] w-full rounded-card px-4 text-left text-[15px] font-semibold border transition-colors ${
                      on ? "border-foreground bg-surface-2" : "border-line bg-surface"
                    }`}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>

            <label className="mt-4 block text-meta text-muted" htmlFor="report-details">
              Anything else we should know? <span className="text-muted/70">(optional)</span>
            </label>
            <textarea
              id="report-details"
              value={details}
              onChange={(e) => setDetails(e.target.value.slice(0, REPORT_DETAILS_MAX))}
              rows={3}
              className="mt-1.5 w-full rounded-card bg-surface-2 border border-line px-3 py-2.5 text-base outline-none focus:border-foreground/50 resize-none"
            />

            {error && <p className="mt-2 text-[14px] text-crowd-packed">{error}</p>}

            <button
              type="button"
              onClick={send}
              disabled={!reason || sending}
              className="mt-4 w-full h-12 rounded-full bg-accent text-black text-[15px] font-bold active:scale-[0.98] transition-transform disabled:opacity-40"
            >
              {sending ? "Sending…" : "Send report"}
            </button>
          </div>
        </div>
      )}

      <Toast message={toast} onDone={() => setToast(null)} offset={84} />
    </>
  );
}
