"use client";

import { useEffect, useState } from "react";
import { reportReasonLabel } from "@/lib/eventReports";

interface ReportRow {
  id: string;
  event_id: string;
  reason: string;
  details: string | null;
  status: string;
  created_at: string;
  reporter_user_id: string | null;
  event: { id: string; event_name: string; date: string; start_time: string | null; venue_name: string | null; status: string; image_url: string | null } | null;
}

interface Group {
  eventId: string;
  event: ReportRow["event"];
  reports: ReportRow[];
}

const TIME_FMT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/New_York",
});

/** /admin → Reports: open reports grouped by event, most-reported first. */
export default function ReportsPanel({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    setError("");
    try {
      const res = await fetch("/api/admin/reports", { cache: "no-store" });
      if (res.status === 401) return onUnauthorized();
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Failed to load reports");
      setSetupNeeded(!!data.setupNeeded);
      const byEvent = new Map<string, Group>();
      for (const r of data.reports as ReportRow[]) {
        const g = byEvent.get(r.event_id) ?? { eventId: r.event_id, event: r.event, reports: [] };
        g.reports.push(r);
        byEvent.set(r.event_id, g);
      }
      setGroups(Array.from(byEvent.values()).sort((a, b) => b.reports.length - a.reports.length));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load reports");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function act(eventId: string, action: "hide" | "dismiss") {
    if (action === "hide" && !window.confirm("Hide this event from the site? (It's set to rejected, not deleted.)")) return;
    setBusy(eventId);
    try {
      const res = await fetch("/api/admin/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, action }),
      });
      if (res.status === 401) return onUnauthorized();
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Update failed");
      setGroups((prev) => prev?.filter((g) => g.eventId !== eventId) ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(null);
    }
  }

  if (setupNeeded) {
    return (
      <div className="glass-card w-full max-w-6xl px-5 py-4">
        <p className="font-semibold">Reports aren&apos;t switched on yet</p>
        <p className="text-sm text-muted mt-1">
          The <code>event_reports</code> table hasn&apos;t been created. Once the DB session adds it, reports from the
          event page&apos;s &ldquo;Report&rdquo; button show up here.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 w-full max-w-6xl">
      {error && <p className="text-red-300 text-sm">{error}</p>}
      {!groups ? (
        <p className="text-muted text-center py-12">Loading reports...</p>
      ) : groups.length === 0 ? (
        <p className="text-muted text-center py-12">No open reports.</p>
      ) : (
        groups.map((g) => (
          <div key={g.eventId} className="glass-card px-4 md:px-6 py-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">
                  {g.event?.event_name ?? "Unknown event"}{" "}
                  <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 align-middle">
                    {g.reports.length} {g.reports.length === 1 ? "report" : "reports"}
                  </span>
                </p>
                <p className="text-sm text-muted">
                  {[g.event?.date, g.event?.start_time, g.event?.venue_name, g.event?.status && `status: ${g.event.status}`]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <a
                href={`/event/${g.eventId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-sm text-accent underline underline-offset-4"
              >
                View
              </a>
            </div>

            <ul className="flex flex-col gap-2">
              {g.reports.map((r) => (
                <li key={r.id} className="text-sm rounded-lg bg-white/5 border border-white/10 px-3 py-2">
                  <p>
                    <span className="font-medium">{reportReasonLabel(r.reason)}</span>
                    <span className="text-muted">
                      {" "}
                      · {TIME_FMT.format(new Date(r.created_at))} · {r.reporter_user_id ? "signed-in user" : "anonymous"}
                    </span>
                  </p>
                  {r.details && <p className="text-muted mt-1 whitespace-pre-line">{r.details}</p>}
                </li>
              ))}
            </ul>

            <div className="flex gap-2">
              <button
                onClick={() => act(g.eventId, "hide")}
                disabled={busy === g.eventId}
                className="flex-1 md:flex-initial px-3 py-2 rounded-lg bg-red-500/20 border border-red-500/50 text-red-300 text-sm font-medium hover:bg-red-500/30 disabled:opacity-50"
              >
                Hide event
              </button>
              <button
                onClick={() => act(g.eventId, "dismiss")}
                disabled={busy === g.eventId}
                className="flex-1 md:flex-initial px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-muted text-sm font-medium hover:border-white/30 disabled:opacity-50"
              >
                Dismiss reports
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
