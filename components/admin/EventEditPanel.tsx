"use client";

import { useEffect, useState } from "react";
import { parseTimeToHourMinute } from "@/lib/eventTiming";

export interface AdminLinkedVenue {
  id: string;
  name: string;
  neighborhood: string | null;
  address: string | null;
}

export interface EventEditFields {
  event_name: string;
  date: string;
  start_time: string;
  end_time: string | null;
  venue_id: string | null;
}

interface VenueHit extends AdminLinkedVenue {
  venue_category: string | null;
}

interface Props {
  event: EventEditFields & { venue_name: string; venue: AdminLinkedVenue | null };
  saving: boolean;
  onSave: (changes: Partial<EventEditFields>, venue: AdminLinkedVenue | null) => void;
  onCancel: () => void;
}

/** Stored "10:00 PM" or "19:30:00" → "22:00" for <input type="time">. */
function toInputTime(stored: string | null): string {
  const hm = stored ? parseTimeToHourMinute(stored) : null;
  return hm ? `${String(hm.hour).padStart(2, "0")}:${String(hm.minute).padStart(2, "0")}` : "";
}

/** "22:00" → "10:00 PM", the format the submit form writes. */
function toStoredTime(input: string): string {
  const [h, m] = input.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

const inputClass =
  "w-full min-h-11 px-3 rounded-lg bg-white/5 border border-white/10 text-sm text-white [color-scheme:dark] outline-none focus:border-accent/60";

export default function EventEditPanel({ event, saving, onSave, onCancel }: Props) {
  const [name, setName] = useState(event.event_name);
  const [date, setDate] = useState(event.date);
  const [start, setStart] = useState(toInputTime(event.start_time));
  const [end, setEnd] = useState(toInputTime(event.end_time));
  const [venue, setVenue] = useState<AdminLinkedVenue | null>(event.venue_id ? event.venue : null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<VenueHit[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/admin/venues?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        const data = await res.json();
        setHits(res.ok ? data.venues : []);
      } catch {
        // aborted or offline — leave the last results
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  function save() {
    const changes: Partial<EventEditFields> = {};
    if (name.trim() !== event.event_name) changes.event_name = name.trim();
    if (date !== event.date) changes.date = date;
    if (start && start !== toInputTime(event.start_time)) changes.start_time = toStoredTime(start);
    if (end !== toInputTime(event.end_time)) changes.end_time = end ? toStoredTime(end) : null;
    const venueId = venue?.id ?? null;
    if (venueId !== event.venue_id) changes.venue_id = venueId;
    onSave(changes, venue);
  }

  const canSave = name.trim().length > 0 && !!date && !!start && !saving;

  return (
    <div className="mt-3 rounded-lg border border-white/10 bg-black/30 p-3 flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Event name
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </label>

      <label className="flex flex-col gap-1 text-xs text-muted">
        Date
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Start
          <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          End
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
        </label>
      </div>

      <div className="flex flex-col gap-1 text-xs text-muted">
        Venue <span className="text-[11px]">Flyer said: {event.venue_name || "—"}</span>
        {venue ? (
          <div className="flex items-center justify-between gap-2 min-h-11 px-3 rounded-lg bg-white/5 border border-white/10">
            <span className="text-sm text-white truncate">
              {venue.name}
              {venue.neighborhood && <span className="text-muted"> · {venue.neighborhood}</span>}
            </span>
            <button type="button" onClick={() => setVenue(null)} className="shrink-0 min-h-11 px-2 text-xs underline text-muted hover:text-white">
              Clear
            </button>
          </div>
        ) : (
          <>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search FYN venues…"
              className={inputClass}
            />
            {searching && <span className="text-[11px]">Searching…</span>}
            {hits.length > 0 && (
              <ul className="rounded-lg border border-white/10 divide-y divide-white/10 max-h-60 overflow-y-auto">
                {hits.map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setVenue(v);
                        setQuery("");
                        setHits([]);
                      }}
                      className="w-full min-h-11 px-3 py-2 text-left hover:bg-white/5"
                    >
                      <span className="block text-sm text-white">{v.name}</span>
                      <span className="block text-[11px] text-muted truncate">
                        {[v.neighborhood, v.address, v.venue_category].filter(Boolean).join(" · ")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {query.trim().length >= 2 && !searching && hits.length === 0 && (
              <span className="text-[11px]">No FYN venue matches. Leave it unlinked or add the venue first.</span>
            )}
          </>
        )}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={save}
          disabled={!canSave}
          className="flex-1 min-h-11 rounded-lg bg-accent text-black text-sm font-semibold disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 px-4 rounded-lg bg-white/5 border border-white/10 text-sm text-muted"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
