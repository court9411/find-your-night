"use client";

import { useEffect } from "react";
import { MapPin } from "lucide-react";
import { track } from "@/lib/analytics";

interface Props {
  where: "tonight" | "map";
  onAllow: () => void;
  onNotNow: () => void;
}

/**
 * Shown before the system location prompt, so the first thing people see
 * isn't a bare "allow location?" dialog. Explains the two real uses:
 * nearby spots and check-in verification.
 */
export default function LocationPrimer({ where, onAllow, onNotNow }: Props) {
  useEffect(() => {
    track("location_primer_shown", { where });
  }, [where]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60" role="dialog" aria-modal="true" aria-labelledby="loc-primer-title">
      <div className="w-full max-w-md rounded-t-sheet bg-surface border-t border-line px-gutter pt-5 pb-[calc(20px+env(safe-area-inset-bottom))] animate-sheetUp">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-background border border-line text-foreground">
          <MapPin size={22} aria-hidden="true" />
        </span>
        <h2 id="loc-primer-title" className="mt-3 text-section text-foreground">
          See what&apos;s near you tonight
        </h2>
        <ul className="mt-2 flex flex-col gap-1.5 text-[15px] text-muted">
          <li>• Spots and events sorted by how close they are</li>
          <li>• Confirms you&apos;re really there when you check in, so crowd reports stay honest</li>
        </ul>
        <p className="mt-2 text-meta text-muted">Your location is never shown to anyone.</p>
        <button
          type="button"
          onClick={() => {
            track("location_primer_accepted", { where });
            onAllow();
          }}
          className="mt-5 w-full h-12 rounded-full bg-accent text-black text-[15px] font-bold active:scale-[0.98] transition-transform"
        >
          Turn on location
        </button>
        <button
          type="button"
          onClick={() => {
            track("location_primer_declined", { where });
            onNotNow();
          }}
          className="mt-2 w-full h-12 rounded-full text-[15px] font-semibold text-muted active:opacity-70"
        >
          Not now
        </button>
      </div>
    </div>
  );
}
