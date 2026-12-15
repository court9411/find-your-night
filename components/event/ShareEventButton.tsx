"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";
import Toast from "@/components/ui/Toast";
import { track } from "@/lib/analytics";
import { getAnonId } from "@/lib/anon";
import { logAction } from "@/lib/track-action";

interface Props {
  eventId: string;
  eventName: string;
  /** Canonical /event/[id] URL — not window.location, which may carry query junk. */
  url: string;
  /** One-line "Sat Dec 19 · 10 PM · Privee on Elm" for the share text. */
  text: string;
  primary?: boolean;
  className?: string;
}

/** Native share sheet when the browser has one; otherwise copies the link. */
export default function ShareEventButton({ eventId, eventName, url, text, primary = false, className = "" }: Props) {
  const [toast, setToast] = useState<string | null>(null);

  function logged(method: "native" | "clipboard") {
    track("event_shared", { event_id: eventId, event_name: eventName, share_method: method });
    try {
      logAction({ anonId: getAnonId(), targetType: "event", targetId: eventId, actionType: "shared" });
    } catch {}
  }

  async function handleShare() {
    if (navigator.share) {
      try {
        await navigator.share({ title: eventName, text, url });
        logged("native");
      } catch {
        // cancelled
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      logged("clipboard");
      setToast("Link copied");
    } catch {
      setToast("Couldn't copy the link");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleShare}
        className={`h-12 inline-flex items-center justify-center gap-2 rounded-full px-5 text-[15px] font-bold active:scale-[0.98] transition-transform ${
          primary ? "bg-accent text-black" : "bg-surface border border-line text-foreground"
        } ${className}`}
      >
        <Share2 size={18} aria-hidden />
        Share
      </button>
      <Toast message={toast} onDone={() => setToast(null)} offset={84} />
    </>
  );
}
