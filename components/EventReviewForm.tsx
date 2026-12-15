"use client";

import { ExtractedEventData } from "@/lib/types";
import PlaceAutocompleteInput, { PlaceDetails } from "@/components/PlaceAutocompleteInput";
import CityAutocompleteInput, { CitySelection } from "@/components/CityAutocompleteInput";
import Chip from "@/components/ui/Chip";
import { RECURRENCE_FREQUENCY_OPTIONS, RECURRENCE_WEEKDAYS } from "@/lib/recurrence";
import { getCincyDateString } from "@/lib/cincyDate";

export const VALID_VIBE_TAGS = [
  "drag show",
  "live music",
  "dance party",
  "chill",
  "rooftop",
  "comedy",
  "art",
  "sports",
  "food",
  "networking",
];

const TIME_OPTIONS = (() => {
  const times: string[] = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += 30) {
    const hour24 = Math.floor(minutes / 60);
    const minute = minutes % 60;
    const period = hour24 < 12 ? "AM" : "PM";
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    times.push(`${hour12}:${minute.toString().padStart(2, "0")} ${period}`);
  }
  return times;
})();

interface EventReviewFormProps {
  data: ExtractedEventData | null;
  missing: string[];
  imageUrl?: string | null;
  onFieldChange: (field: keyof ExtractedEventData, value: string | string[] | boolean | null) => void;
  onPlaceSelected: (place: PlaceDetails) => void;
  onCitySelected: (selection: CitySelection) => void;
  onTogglePrivateLocation: (checked: boolean) => void;
  onToggleVibeTag: (tag: string) => void;
}

// 16px text so iOS doesn't zoom on focus; 48px tall for thumbs.
const BASE_INPUT =
  "w-full min-w-0 h-12 rounded-card bg-surface-2 border px-3.5 text-base text-foreground outline-none placeholder:text-muted/70 [color-scheme:dark] disabled:opacity-40";

function inputClass(invalid: boolean) {
  return `${BASE_INPUT} ${invalid ? "border-[#FF9F1C] focus:border-[#FF9F1C]" : "border-line focus:border-foreground/50"}`;
}

function Label({ children, htmlFor, optional }: { children: React.ReactNode; htmlFor?: string; optional?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-meta font-semibold text-muted">
      {children}
      {optional && <span className="font-normal text-muted/70"> (optional)</span>}
    </label>
  );
}

function FieldError({ show, children }: { show: boolean; children: React.ReactNode }) {
  if (!show) return null;
  return <p className="mt-1 text-meta text-[#FF9F1C]">{children}</p>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-card bg-surface border border-line p-4">
      <h2 className="text-[15px] font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex min-h-[44px] items-center justify-between gap-3 cursor-pointer">
      <span className="text-[15px]">{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className="relative h-7 w-12 shrink-0 rounded-full bg-surface-2 border border-line transition-colors peer-checked:bg-accent peer-checked:border-accent after:absolute after:top-0.5 after:left-0.5 after:h-[22px] after:w-[22px] after:rounded-full after:bg-foreground after:transition-transform peer-checked:after:translate-x-5 peer-checked:after:bg-black peer-focus-visible:ring-2 peer-focus-visible:ring-foreground/60"
      />
    </label>
  );
}

/**
 * Review-and-confirm for a submitted event (flyer/link extraction or manual
 * entry). Mobile-first: one column, grouped sections, 48px inputs. Required
 * fields that are missing are outlined and labelled, not blocked silently.
 */
export default function EventReviewForm({
  data,
  missing,
  imageUrl,
  onFieldChange,
  onPlaceSelected,
  onCitySelected,
  onTogglePrivateLocation,
  onToggleVibeTag,
}: EventReviewFormProps) {
  // No end time entered is exactly what "Until close" means (falls back to
  // the 4am-rollover heuristic in lib/eventTiming.ts) — so the toggle is
  // derived from whether endTime is set, not a separate field.
  const untilClose = !data?.endTime;
  const has = (f: string) => missing.includes(f);

  return (
    <div className="flex flex-col gap-4 w-full">
      {imageUrl && (
        <div className="flex justify-center rounded-card bg-surface-2 border border-line overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt="Your flyer" className="max-h-64 w-auto object-contain" />
        </div>
      )}

      <Section title="What & when">
        <div>
          <Label htmlFor="ev-name">Event name</Label>
          <input
            id="ev-name"
            type="text"
            value={data?.eventName || ""}
            onChange={(e) => onFieldChange("eventName", e.target.value)}
            className={inputClass(has("eventName"))}
          />
          <FieldError show={has("eventName")}>Add the event name</FieldError>
        </div>

        <div>
          <Label htmlFor="ev-date">Date</Label>
          <input
            id="ev-date"
            type="date"
            value={data?.date || ""}
            min={getCincyDateString()}
            onChange={(e) => onFieldChange("date", e.target.value)}
            className={inputClass(has("date") || has("datePast"))}
          />
          <FieldError show={has("date")}>Add the date</FieldError>
          <FieldError show={has("datePast")}>That date has already passed</FieldError>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <Label htmlFor="ev-start">Starts</Label>
            <select
              id="ev-start"
              value={data?.startTime || ""}
              onChange={(e) => onFieldChange("startTime", e.target.value)}
              className={inputClass(false)}
            >
              <option value="">Time</option>
              {TIME_OPTIONS.map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <Label htmlFor="ev-end">Ends</Label>
            <select
              id="ev-end"
              value={data?.endTime || ""}
              onChange={(e) => onFieldChange("endTime", e.target.value)}
              disabled={untilClose}
              className={inputClass(false)}
            >
              <option value="">Until close</option>
              {TIME_OPTIONS.map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Toggle
          label="Goes until close"
          checked={untilClose}
          onChange={(checked) => onFieldChange("endTime", checked ? "" : TIME_OPTIONS[0])}
        />

        <Toggle label="Happens every week / month" checked={!!data?.isRecurring} onChange={(c) => onFieldChange("isRecurring", c)} />
        {data?.isRecurring && (
          <div className="flex flex-col gap-4">
            <div>
              <Label htmlFor="ev-freq">How often</Label>
              <select
                id="ev-freq"
                value={data?.recurrenceFrequency || "weekly"}
                onChange={(e) => onFieldChange("recurrenceFrequency", e.target.value)}
                className={inputClass(false)}
              >
                {RECURRENCE_FREQUENCY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {data?.recurrenceFrequency !== "monthly" && (
              <div>
                <Label>Which days</Label>
                <div className="flex flex-wrap gap-2">
                  {RECURRENCE_WEEKDAYS.map((day) => {
                    const isOn = !!data?.recurrenceDays?.includes(day);
                    return (
                      <Chip
                        key={day}
                        active={isOn}
                        onClick={() => {
                          const current = data?.recurrenceDays || [];
                          onFieldChange("recurrenceDays", isOn ? current.filter((d) => d !== day) : [...current, day]);
                        }}
                        className="capitalize"
                      >
                        {day.slice(0, 3)}
                      </Chip>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <Label htmlFor="ev-recur-end" optional>
                Last date
              </Label>
              <input
                id="ev-recur-end"
                type="date"
                value={data?.recurrenceEndDate || ""}
                min={data?.date || getCincyDateString()}
                onChange={(e) => onFieldChange("recurrenceEndDate", e.target.value)}
                className={inputClass(false)}
              />
            </div>
          </div>
        )}
      </Section>

      <Section title="Where">
        <div>
          <Label>Venue</Label>
          <PlaceAutocompleteInput
            value={data?.venueName || ""}
            onChange={(value) => onFieldChange("venueName", value)}
            onPlaceSelected={onPlaceSelected}
            placeholder="Start typing a venue…"
            className={inputClass(has("venueName"))}
          />
          <FieldError show={has("venueName")}>Add the venue</FieldError>
          {data?.neighborhood && <p className="mt-1 text-meta text-muted">{data.neighborhood}</p>}
        </div>

        <div>
          <Label>City</Label>
          <CityAutocompleteInput
            value={data?.city || ""}
            onChange={(value) => onFieldChange("city", value)}
            onCitySelected={onCitySelected}
            placeholder="Start typing a city…"
            className={inputClass(has("city"))}
          />
          <FieldError show={has("city")}>Add the city</FieldError>
        </div>

        <Toggle
          label="Private location — address shared after RSVP"
          checked={!!data?.isPrivateLocation}
          onChange={onTogglePrivateLocation}
        />
        {data?.isPrivateLocation ? (
          <div>
            <Label htmlFor="ev-private" optional>
              Note for guests
            </Label>
            <input
              id="ev-private"
              type="text"
              placeholder="e.g. DM us for the address"
              value={data?.privateLocationNote || ""}
              onChange={(e) => onFieldChange("privateLocationNote", e.target.value)}
              className={inputClass(false)}
              maxLength={200}
            />
            <p className="mt-1 text-meta text-muted">We show the city and this note — never the address.</p>
          </div>
        ) : (
          <div>
            <Label htmlFor="ev-address">Address</Label>
            <input
              id="ev-address"
              type="text"
              value={data?.address || ""}
              onChange={(e) => onFieldChange("address", e.target.value)}
              className={inputClass(false)}
            />
          </div>
        )}
      </Section>

      <Section title="Details">
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <Label htmlFor="ev-price" optional>
              Price
            </Label>
            <input
              id="ev-price"
              type="text"
              placeholder="Free, $20…"
              value={data?.price || ""}
              onChange={(e) => onFieldChange("price", e.target.value)}
              className={inputClass(false)}
            />
          </div>
          <div className="min-w-0">
            <Label htmlFor="ev-tickets" optional>
              Ticket link
            </Label>
            <input
              id="ev-tickets"
              type="url"
              inputMode="url"
              placeholder="https://"
              value={data?.ticketLink || ""}
              onChange={(e) => onFieldChange("ticketLink", e.target.value)}
              className={inputClass(false)}
            />
          </div>
        </div>

        <div>
          <Label optional>Vibe (up to 4)</Label>
          <div className="flex flex-wrap gap-2">
            {VALID_VIBE_TAGS.map((tag) => (
              <Chip key={tag} active={!!data?.vibeTags?.includes(tag)} onClick={() => onToggleVibeTag(tag)}>
                {tag}
              </Chip>
            ))}
          </div>
        </div>

        <div>
          <Label htmlFor="ev-desc" optional>
            Description
          </Label>
          <textarea
            id="ev-desc"
            value={data?.description || ""}
            onChange={(e) => onFieldChange("description", e.target.value)}
            className="w-full min-h-28 rounded-card bg-surface-2 border border-line px-3.5 py-3 text-base outline-none focus:border-foreground/50 resize-none"
            maxLength={1000}
          />
        </div>
      </Section>
    </div>
  );
}
