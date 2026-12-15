import Link from "next/link";
import { Megaphone } from "lucide-react";

/**
 * Promoter entry point. Today it opens the add-event flow; the promoter
 * dashboard (parked until after the redesign) will hang off this later.
 */
export default function HostingCard() {
  return (
    <section className="rounded-card bg-surface border border-line p-4 flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-background border border-line text-foreground">
        <Megaphone size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-card-title text-foreground">Hosting an event?</p>
        <p className="mt-0.5 text-meta text-muted">
          Post it with a flyer or link and it shows up in Tonight once it&apos;s approved. Promoter tools are coming soon.
        </p>
        <Link
          href="/submit"
          className="mt-3 inline-flex h-11 items-center justify-center rounded-full border border-line px-5 text-[14px] font-semibold text-foreground active:scale-[0.98] transition-transform"
        >
          Post an event
        </Link>
      </div>
    </section>
  );
}
