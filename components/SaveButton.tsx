"use client";

import { useSaveEvent } from "@/lib/useSaveEvent";
import { useSaveVenue } from "@/lib/useSaveVenue";
import SaveAuthModal from "@/components/SaveAuthModal";
import { Heart } from "lucide-react";

interface SaveButtonProps {
  itemType: "event" | "venue";
  itemId: string;
  scoringTargetId?: string;
  className?: string;
}

// itemType is a fixed prop per call site (every usage passes a literal
// "event" or "venue", never a variable that changes), so branching into two
// inner components — each calling exactly one save hook, unconditionally —
// keeps this rules-of-hooks safe while still giving each entity type its
// own real hook, not a generic one that has to be told which table to hit.
export default function SaveButton(props: SaveButtonProps) {
  return props.itemType === "event" ? <EventSaveButton {...props} /> : <VenueSaveButton {...props} />;
}

function EventSaveButton({ itemId, className }: SaveButtonProps) {
  const state = useSaveEvent(itemId);
  return <SaveButtonView {...state} className={className} />;
}

function VenueSaveButton({ itemId, scoringTargetId, className }: SaveButtonProps) {
  const state = useSaveVenue(itemId, scoringTargetId);
  return <SaveButtonView {...state} className={className} />;
}

export interface SaveButtonViewProps {
  saved: boolean;
  loading: boolean;
  justSaved: boolean;
  showAuthModal: boolean;
  toggle: () => void;
  handleAuthed: (user: import("@supabase/supabase-js").User) => void;
  closeAuthModal: () => void;
  className?: string;
}

// Exported so the /styleguide route can render it without hitting the DB.
export function SaveButtonView({
  saved,
  loading,
  justSaved,
  showAuthModal,
  toggle,
  handleAuthed,
  closeAuthModal,
  className = "",
}: SaveButtonViewProps) {
  function handleClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    toggle();
  }

  return (
    <div className={`relative inline-flex ${className}`}>
      <button
        onClick={handleClick}
        disabled={loading}
        aria-label={saved ? "Unsave" : "Save"}
        aria-pressed={saved}
        className={`flex items-center justify-center w-11 h-11 rounded-full transition-colors duration-200 active:scale-90 ${
          saved
            ? "bg-accent-pink/15 text-accent-pink"
            : "text-muted hover:text-foreground hover:bg-white/5"
        }`}
      >
        <Heart
          key={saved ? "saved" : "unsaved"}
          className={`w-5 h-5 ${saved ? "animate-saveBounce" : ""}`}
          fill={saved ? "currentColor" : "none"}
          strokeWidth={1.9}
          aria-hidden
        />
      </button>

      {justSaved && (
        <span className="pointer-events-none absolute top-full left-1/2 mt-1.5 whitespace-nowrap text-[11px] font-semibold text-accent-pink bg-black/90 border border-accent-pink/30 rounded-full px-2.5 py-1 animate-toastPop z-10">
          Saved ✓
        </span>
      )}

      {showAuthModal && (
        <SaveAuthModal onClose={closeAuthModal} onAuthed={handleAuthed} />
      )}
    </div>
  );
}
