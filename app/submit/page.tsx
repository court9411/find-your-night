"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ImagePlus, Link2, MapPinPlus } from "lucide-react";
import { ExtractedEventData } from "@/lib/types";
import { PlaceDetails } from "@/components/PlaceAutocompleteInput";
import { CitySelection } from "@/components/CityAutocompleteInput";
import EventReviewForm from "@/components/EventReviewForm";
import { compressImage } from "@/lib/imageCompression";
import { track } from "@/lib/analytics";
import { createClient } from "@/lib/supabase/client";
import { getCincyDateString } from "@/lib/cincyDate";
import PicksLink from "@/components/PicksLink";
import { isAccountUser } from "@/lib/authUser";

const SECRET_LOCATION_NAME = "Secret Location";

const BLANK_EVENT_DATA: ExtractedEventData = {
  eventName: "",
  date: "",
  startTime: "",
  endTime: null,
  venueName: "",
  address: "",
  neighborhood: "",
  city: "",
  state: null,
  description: "",
  price: "",
  ticketLink: "",
  vibeTags: [],
  lat: null,
  lng: null,
  isPrivateLocation: false,
  privateLocationNote: "",
  isRecurring: false,
  recurrenceFrequency: "weekly",
  recurrenceDays: [],
  recurrenceEndDate: null,
};

type Stage = "input" | "extracting" | "preview" | "success";

export default function SubmitPage() {
  const [stage, setStage] = useState<Stage>("input");
  const [extracted, setExtracted] = useState<ExtractedEventData | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [submittedName, setSubmittedName] = useState<string | null>(null);
  const [extractingFrom, setExtractingFrom] = useState<"image" | "url">("url");
  const router = useRouter();
  const [editedData, setEditedData] = useState<ExtractedEventData | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [isAuthed, setIsAuthed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (cancelled) return;
      setIsAuthed(isAccountUser(user)); // anonymous check-in users must sign in to submit
      setAuthChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function getMissingFields(): string[] {
    const data = editedData || extracted;
    if (!data) return [];
    const missing: string[] = [];
    if (!data.eventName?.trim()) missing.push("eventName");
    if (!data.date?.trim()) missing.push("date");
    else if (data.date < getCincyDateString()) missing.push("datePast");
    if (!data.venueName?.trim()) missing.push("venueName");
    if (!data.city?.trim()) missing.push("city");
    return missing;
  }

  function resetToStart() {
    if (stage === "preview") track("submit_abandoned", { stage: "preview" });
    setStage("input");
    setExtracted(null);
    setEditedData(null);
    setImageUrl(null);
    setError("");
  }

  function startManualEntry() {
    setExtracted(BLANK_EVENT_DATA);
    setEditedData(BLANK_EVENT_DATA);
    setImageUrl(null);
    setError("");
    setStage("preview");
  }

  async function handleExtract(url: string, imageBase64?: string, mimeType?: string) {
    setStage("extracting");
    setExtractingFrom(imageBase64 ? "image" : "url");
    setError("");
    track("submit_started", { method: imageBase64 ? "image" : "url" });

    try {
      const payload = imageBase64
        ? { image: imageBase64, mimeType }
        : { url };

      const res = await fetch("/api/extract-event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Extraction failed");
      }

      setExtracted(data.eventData);
      setEditedData(data.eventData);
      setImageUrl(data.ogImage);
      setStage("preview");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to extract event data"
      );
      track("submit_abandoned", { stage: "extracting" });
      setStage("input");
    }
  }

  function handleUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    const input = (e.target as HTMLFormElement).elements.namedItem(
      "urlInput"
    ) as HTMLInputElement;
    const url = input.value.trim();

    if (!url) {
      setError("Paste a link first");
      return;
    }

    handleExtract(url);
  }

  async function handleImageUpload(file: File) {
    // Any image the browser can decode (screenshots, iPhone photos…) —
    // compressImage re-encodes it as JPEG.
    if (file.type && !file.type.startsWith("image/")) {
      setError("That file isn't an image — try a photo or screenshot of the flyer");
      return;
    }

    try {
      const { base64, mimeType } = await compressImage(file);
      handleExtract("", base64, mimeType);
    } catch {
      setError("Couldn't read that image. Try a screenshot of the flyer instead.");
    }
  }

  async function handleFinalSubmit() {
    const missing = getMissingFields();
    if (missing.includes("datePast")) {
      setError("Event date can't be in the past.");
      return;
    }
    const requiredMissing = missing.filter((f) => f !== "datePast");
    if (requiredMissing.length > 0) {
      const names: Record<string, string> = { eventName: "event name", date: "date", venueName: "venue", city: "city" };
      setError(`Add the ${requiredMissing.map((f) => names[f] ?? f).join(", ")} to submit.`);
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const data = editedData || extracted;
      if (!data) throw new Error("No event data");

      const submitRes = await fetch("/api/pending-events/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventData: data,
          imageUrl,
        }),
      });

      const submitData = await submitRes.json();

      if (!submitRes.ok) {
        throw new Error(submitData.error || "Submission failed");
      }

      // No share link yet: the event page only exists once it's approved
      // (the approval email links to it).
      setSubmittedName(data.eventName || "Your event");

      track("submit_completed", { event_name: data.eventName, venue_name: data.venueName });
      setStage("success");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to submit event"
      );
    } finally {
      setSubmitting(false);
    }
  }

  function updateEditedData(
    field: keyof ExtractedEventData,
    value: string | string[] | boolean | null
  ) {
    setEditedData((prev) =>
      prev ? { ...prev, [field]: value } : prev
    );
  }

  function toggleVibeTag(tag: string) {
    const current = editedData?.vibeTags || [];
    const next = current.includes(tag)
      ? current.filter((t) => t !== tag)
      : [...current, tag].slice(0, 4);
    updateEditedData("vibeTags", next);
  }

  function handlePlaceSelected(place: PlaceDetails) {
    setEditedData((prev) =>
      prev
        ? {
            ...prev,
            venueName: place.name || prev.venueName,
            address: place.address || prev.address,
            neighborhood: place.neighborhood || prev.neighborhood,
            city: prev.city || place.city,
            state: prev.state || place.state || null,
            lat: place.lat,
            lng: place.lng,
          }
        : prev
    );
  }

  function handleCitySelected(selection: CitySelection) {
    setEditedData((prev) =>
      prev
        ? {
            ...prev,
            city: selection.city,
            state: selection.state || null,
          }
        : prev
    );
  }

  function togglePrivateLocation(checked: boolean) {
    setEditedData((prev) => {
      if (!prev) return prev;
      const venueName =
        checked && !prev.venueName?.trim() ? SECRET_LOCATION_NAME : prev.venueName;
      return { ...prev, isPrivateLocation: checked, venueName };
    });
  }

  const header = (title: string, onBack: () => void, right?: React.ReactNode) => (
    <header className="sticky top-0 z-30 flex items-center gap-1 px-2 pt-[env(safe-area-inset-top)] bg-background/90 backdrop-blur">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        className="w-11 h-11 flex items-center justify-center rounded-full text-foreground active:opacity-70"
      >
        <ArrowLeft size={20} aria-hidden />
      </button>
      <h1 className="flex-1 text-section">{title}</h1>
      {right}
    </header>
  );

  const errorBox = error && (
    <p role="alert" className="rounded-card border border-crowd-packed/40 bg-crowd-packed/10 px-3 py-2.5 text-[14px] text-foreground">
      {error}
    </p>
  );

  const leave = () => (window.history.length > 1 ? router.back() : router.push("/results"));

  // AUTH GATE
  if (!authChecked) {
    return (
      <main className="flex flex-col items-center justify-center min-h-screen px-gutter">
        <span className="w-8 h-8 rounded-full border-2 border-line border-t-accent animate-spin" aria-label="Loading" />
      </main>
    );
  }

  if (!isAuthed) {
    return (
      <main className="min-h-screen">
        {header("Post an event", leave)}
        <div className="flex flex-col items-center gap-4 px-gutter pt-16 text-center max-w-sm mx-auto">
          <h2 className="text-title">Sign in to post</h2>
          <p className="text-[15px] text-muted">
            Posts are tied to a real account so the feed stays trustworthy. It takes a few seconds.
          </p>
          <Link
            href="/login"
            className="mt-2 w-full h-12 inline-flex items-center justify-center rounded-full bg-accent text-black text-[15px] font-bold active:scale-[0.98] transition-transform"
          >
            Sign in
          </Link>
          <PicksLink className="h-11 inline-flex items-center text-[14px] text-muted">Not now</PicksLink>
        </div>
      </main>
    );
  }

  // INPUT STAGE
  if (stage === "input") {
    return (
      <main className="min-h-screen pb-10">
        {header("Post an event", leave)}
        <div className="flex flex-col gap-4 px-gutter pt-2 max-w-md mx-auto">
          <p className="text-[15px] text-muted">
            Drop the flyer or paste a link — we&apos;ll fill in the details. You just check them.
          </p>

          {errorBox}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-4 min-h-[88px] rounded-card bg-surface border border-line px-4 py-4 text-left active:scale-[0.98] transition-transform"
          >
            <span className="flex-none w-12 h-12 rounded-full bg-accent text-black flex items-center justify-center">
              <ImagePlus size={24} aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-[17px] font-bold">Upload the flyer</span>
              <span className="block text-meta text-muted">A photo or screenshot works</span>
            </span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) handleImageUpload(file);
            }}
          />

          <form onSubmit={handleUrlSubmit} className="flex flex-col gap-2 rounded-card bg-surface border border-line p-4">
            <label htmlFor="urlInput" className="flex items-center gap-2 text-[15px] font-bold">
              <Link2 size={18} aria-hidden />
              Or paste a link
            </label>
            <p className="text-meta text-muted -mt-1">Instagram post, Eventbrite, Partiful, a venue page…</p>
            <div className="flex gap-2">
              <input
                id="urlInput"
                type="url"
                name="urlInput"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="https://"
                className="flex-1 min-w-0 h-12 rounded-card bg-surface-2 border border-line px-3.5 text-base outline-none focus:border-foreground/50 placeholder:text-muted/70"
              />
              <button
                type="submit"
                className="shrink-0 h-12 px-4 rounded-full bg-surface-2 border border-line text-[15px] font-bold active:scale-95 transition-transform"
              >
                Get details
              </button>
            </div>
          </form>

          <button
            type="button"
            onClick={startManualEntry}
            className="h-11 text-[14px] text-muted underline underline-offset-4 self-center"
          >
            No flyer or link? Type it in
          </button>

          <Link
            href="/submit/venue"
            className="mt-2 flex items-center gap-3 rounded-card border border-line px-4 py-3 text-[14px] text-muted active:opacity-70"
          >
            <MapPinPlus size={18} aria-hidden />
            Know a spot that&apos;s missing? Add a venue instead
          </Link>
        </div>
      </main>
    );
  }

  // EXTRACTING STAGE
  if (stage === "extracting") {
    return (
      <main className="flex flex-col items-center justify-center min-h-screen gap-3 px-gutter text-center">
        <span className="w-10 h-10 rounded-full border-2 border-line border-t-accent animate-spin" aria-hidden />
        <h1 className="text-section">{extractingFrom === "image" ? "Reading your flyer…" : "Reading that page…"}</h1>
        <p className="text-meta text-muted max-w-xs">Pulling out the name, date, venue and price. Usually about 10 seconds.</p>
      </main>
    );
  }

  // PREVIEW STAGE
  if (stage === "preview") {
    const missing = getMissingFields();
    const blocking = missing.length;

    return (
      <main className="min-h-screen pb-32">
        {header(
          "Check the details",
          resetToStart,
          <button type="button" onClick={resetToStart} className="h-11 px-3 text-[14px] text-muted active:opacity-70">
            Start over
          </button>
        )}
        <div className="flex flex-col gap-4 px-gutter pt-1 max-w-md mx-auto">
          <p className="text-[14px] text-muted">
            {blocking > 0
              ? "Fill in the highlighted fields, then submit. Everything else is optional."
              : "Looks good? Fix anything that's off, then submit."}
          </p>
          {errorBox}
          <EventReviewForm
            data={editedData}
            missing={missing}
            imageUrl={imageUrl}
            onFieldChange={updateEditedData}
            onPlaceSelected={handlePlaceSelected}
            onCitySelected={handleCitySelected}
            onTogglePrivateLocation={togglePrivateLocation}
            onToggleVibeTag={toggleVibeTag}
          />
        </div>

        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-background/95 backdrop-blur px-gutter pt-3"
          style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}
        >
          <div className="max-w-md mx-auto">
            <button
              type="button"
              onClick={handleFinalSubmit}
              disabled={submitting}
              className="w-full h-12 rounded-full bg-accent text-black text-[15px] font-bold active:scale-[0.98] transition-transform disabled:opacity-50"
            >
              {submitting ? "Sending…" : "Submit for review"}
            </button>
          </div>
        </div>
      </main>
    );
  }

  // SUCCESS STAGE
  if (stage === "success" && submittedName) {
    return (
      <main className="flex flex-col items-center justify-center min-h-screen gap-4 px-gutter text-center">
        <span className="w-14 h-14 rounded-full bg-accent text-black flex items-center justify-center" aria-hidden>
          <Check size={28} strokeWidth={3} />
        </span>
        <h1 className="text-title">Sent for review</h1>
        <p className="text-[15px] text-muted max-w-xs">
          <span className="text-foreground font-semibold">{submittedName}</span> is in the queue. We usually review within
          24 hours and email you when it&apos;s live — with a link that&apos;s ready to share.
        </p>
        <div className="mt-2 flex flex-col gap-2 w-full max-w-xs">
          <PicksLink className="h-12 inline-flex items-center justify-center rounded-full bg-accent text-black text-[15px] font-bold active:scale-[0.98] transition-transform">
            Back to Tonight
          </PicksLink>
          <button
            type="button"
            onClick={() => {
              setSubmittedName(null);
              resetToStart();
            }}
            className="h-11 text-[14px] text-muted active:opacity-70"
          >
            Post another
          </button>
        </div>
      </main>
    );
  }

  return null;
}
