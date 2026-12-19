import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));
// react's cache() only exists in the server build Next uses.
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

import { absoluteWhen, cleanNeighborhood, eventPlaceLine, eventPreviewDescription, PublicEvent, withCanonicalVenue } from "@/lib/eventShare";
import { isMissingTable, isReportReason, reportReasonLabel } from "@/lib/eventReports";

describe("absoluteWhen", () => {
  it("is absolute, never relative (previews are cached for days)", () => {
    expect(absoluteWhen("2026-12-19", new Date("2026-12-20T03:00:00Z"))).toBe("Sat Dec 19 · 10 PM");
    expect(absoluteWhen("2026-12-19", null)).toBe("Sat Dec 19");
  });
});

describe("eventPlaceLine", () => {
  it("hides the venue for private locations", () => {
    expect(eventPlaceLine({ is_private_location: true, city: "Cincinnati", venue_name: "Secret", neighborhood: "OTR" })).toBe(
      "Private location · Cincinnati"
    );
  });
  it("omits missing parts cleanly", () => {
    expect(eventPlaceLine({ is_private_location: false, city: null, venue_name: "Privee", neighborhood: null })).toBe("Privee");
    expect(eventPlaceLine({ is_private_location: false, city: null, venue_name: "", neighborhood: null })).toBeNull();
  });
});

describe("eventPreviewDescription", () => {
  const base = {
    event: { is_private_location: false, city: null, venue_name: "Privee on Elm", neighborhood: "OTR", price: "$10" },
    date: "2026-12-19",
    start: new Date("2026-12-20T03:00:00Z"),
    end: null,
    ended: false,
    recurrence: null,
  } as unknown as PublicEvent;

  it("date · place · price", () => {
    expect(eventPreviewDescription(base)).toBe("Sat Dec 19 · 10 PM · Privee on Elm · OTR · $10");
  });
  it("recurring shows the rule and the next date", () => {
    expect(eventPreviewDescription({ ...base, recurrence: "Every Saturday" })).toBe(
      "Every Saturday · next Sat Dec 19 · 10 PM · Privee on Elm · OTR · $10"
    );
  });
  it("never claims an ended event is upcoming", () => {
    expect(eventPreviewDescription({ ...base, ended: true })).toBe("This event has ended · Privee on Elm · OTR · $10");
  });
});

describe("event reports helpers", () => {
  it("recognizes a missing table", () => {
    expect(isMissingTable({ code: "PGRST205", message: "Could not find the table 'public.event_reports' in the schema cache" })).toBe(true);
    expect(isMissingTable({ code: "42P01", message: 'relation "event_reports" does not exist' })).toBe(true);
    expect(isMissingTable({ code: "23505", message: "duplicate key" })).toBe(false);
    expect(isMissingTable(null)).toBe(false);
  });
  it("validates reasons", () => {
    expect(isReportReason("spam")).toBe(true);
    expect(isReportReason("nope")).toBe(false);
    expect(reportReasonLabel("not_happening")).toBe("Cancelled or not happening");
  });
});

describe("withCanonicalVenue", () => {
  const row = { venue_id: "v1", venue_name: "The District", neighborhood: "Northside" };

  it("uses the linked venue's stored name and neighborhood", () => {
    const out = withCanonicalVenue(row, { name: "The District Kitchen and Cocktails", neighborhood: "OTR" });
    expect(out.venue_name).toBe("The District Kitchen and Cocktails");
    expect(out.neighborhood).toBe("OTR");
  });

  it("keeps the flyer name for unlinked events", () => {
    const out = withCanonicalVenue({ ...row, venue_id: null }, null);
    expect(out.venue_name).toBe("The District");
  });

  it("falls back to the event's neighborhood when the venue has none", () => {
    expect(withCanonicalVenue(row, { name: "ORO", neighborhood: null }).neighborhood).toBe("Northside");
  });

  it("never shows a ZIP code as the neighborhood", () => {
    expect(withCanonicalVenue(row, { name: "ORO", neighborhood: "45202" }).neighborhood).toBe("Northside");
    expect(withCanonicalVenue({ ...row, neighborhood: "45219" }, { name: "ORO", neighborhood: null }).neighborhood).toBeNull();
    expect(cleanNeighborhood("  ")).toBeNull();
  });
});
