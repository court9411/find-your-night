import Link from "next/link";
import { Sparkles } from "lucide-react";

/** One-row entry to the picker (Plan tab). Replaces the old oversized PickerEntryCard. */
export default function FindMyNightBanner() {
  return (
    <div className="mx-gutter rounded-card p-px bg-gradient-to-r from-accent-pink to-accent">
      <div className="flex items-center gap-3 rounded-[15px] bg-surface px-3 py-2.5">
        <Sparkles className="text-accent-pink shrink-0" size={20} aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-bold leading-tight">Not sure what tonight is?</p>
          <p className="text-meta text-muted leading-tight">3 quick questions. A plan for tonight.</p>
        </div>
        <Link
          href="/picker"
          className="shrink-0 inline-flex items-center h-11 px-3.5 rounded-full bg-accent text-black text-[13px] font-bold active:scale-95 transition-transform"
        >
          Find My Night
        </Link>
      </div>
    </div>
  );
}
