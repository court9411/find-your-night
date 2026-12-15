import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Ticket } from "lucide-react";
import EventImage from "@/components/EventImage";
import EventDetailTracker from "@/components/EventDetailTracker";
import SaveButton from "@/components/SaveButton";
import DirectionsLink from "@/components/DirectionsLink";
import PicksLink from "@/components/PicksLink";
import Tag from "@/components/ui/Tag";
import ShareEventButton from "@/components/event/ShareEventButton";
import ReportEventButton from "@/components/event/ReportEventButton";
import TicketLink from "@/components/TicketLink";
import { formatEventWhen } from "@/lib/happening";
import { shortCover } from "@/lib/feedFormat";
import { absoluteWhen, eventPlaceLine, eventPreviewDescription, eventUrl, loadPublicEvent, SITE_URL } from "@/lib/eventShare";

// Relative dates ("Tonight 10 PM") must be computed per request.
export const dynamic = "force-dynamic";

interface PageProps {
  params: { id: string };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const p = await loadPublicEvent(params.id);
  if (!p) return { title: "Event not found · Find Your Night" };
  const title = p.event.event_name;
  const description = eventPreviewDescription(p);
  const url = eventUrl(p.event.id);
  return {
    metadataBase: new URL(SITE_URL),
    title: `${title} · Find Your Night`,
    description,
    alternates: { canonical: url },
    // og:image comes from ./opengraph-image.tsx (flyer + name + date + venue).
    openGraph: { type: "website", siteName: "Find Your Night", title, description, url },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function EventPage({ params }: PageProps) {
  const p = await loadPublicEvent(params.id);
  if (!p) notFound();
  const { event: e, ended } = p;

  const when = ended ? absoluteWhen(p.date, p.start) : formatEventWhen(p.start, p.end, p.date);
  const place = eventPlaceLine(e);
  const cover = shortCover(e.price);
  const tags = (e.vibe_tags ?? []).filter((t) => t.trim().length > 0).slice(0, 4);
  const shareText = eventPreviewDescription(p);
  const hasTickets = !ended && !!e.ticket_link;

  return (
    <main className="min-h-screen pb-32">
      <EventDetailTracker eventId={e.id} eventName={e.event_name} vibeTags={e.vibe_tags ?? []} />

      <header className="sticky top-0 z-30 flex items-center justify-between px-2 pt-[env(safe-area-inset-top)] bg-background/90 backdrop-blur">
        <PicksLink ariaLabel="Back to Tonight" className="w-11 h-11 flex items-center justify-center rounded-full text-foreground active:opacity-70">
          <ArrowLeft size={20} aria-hidden="true" />
        </PicksLink>
        <SaveButton itemType="event" itemId={e.id} />
      </header>

      <div className="px-gutter pt-1 max-w-md mx-auto">
        {/* Fixed 4:5 box so a late-loading flyer can't shove the page down.
            Flyers of any shape sit whole inside it (object-contain) over a
            blurred copy of themselves, so there are no empty bars. */}
        <div className="relative aspect-[4/5] rounded-card overflow-hidden bg-surface-2">
          {e.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={e.image_url} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-50" />
          )}
          <EventImage
            src={e.image_url}
            alt={e.event_name}
            tags={e.vibe_tags}
            className="relative w-full h-full object-contain"
            fallbackClassName="w-full h-full"
          />
        </div>

        {ended && (
          <p className="mt-4 rounded-card bg-surface-2 border border-line px-3 py-2.5 text-[14px]">
            This event has ended.{" "}
            <PicksLink className="font-semibold text-foreground underline underline-offset-4">See what&apos;s on tonight</PicksLink>
          </p>
        )}

        <p className="mt-5 text-[14px] font-bold text-foreground">
          {when}
          {p.recurrence && !ended && <span className="font-medium text-muted"> · {p.recurrence}</span>}
        </p>
        <h1 className="mt-1 text-title">{e.event_name}</h1>

        {place && (
          <p className="mt-2 text-[15px] text-muted">
            {e.venue_id && !e.is_private_location ? (
              <Link href={`/venue/${e.venue_id}`} className="text-foreground font-semibold underline-offset-4 hover:underline">
                {place}
              </Link>
            ) : (
              place
            )}
          </p>
        )}

        {(cover || tags.length > 0) && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {cover && <Tag className="text-foreground">{cover}</Tag>}
            {tags.map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </div>
        )}

        {e.is_private_location && e.private_location_note && (
          <p className="mt-4 rounded-card bg-surface-2 border border-line px-3 py-2.5 text-[14px] text-muted">
            {e.private_location_note}
          </p>
        )}

        {!e.is_private_location && !ended && (e.address || (e.lat != null && e.lng != null)) && (
          <div className="mt-4">
            <DirectionsLink
              targetType="event"
              targetId={e.id}
              address={e.address}
              lat={e.lat}
              lng={e.lng}
              className="inline-flex items-center gap-2 min-h-11 text-[14px] text-foreground underline underline-offset-4"
            />
          </div>
        )}

        {e.description && <p className="mt-5 text-[15px] leading-relaxed text-foreground/90 whitespace-pre-line">{e.description}</p>}

        <div className="mt-8 flex items-center justify-between border-t border-line pt-4">
          <Link href="/submit" className="h-11 inline-flex items-center text-meta text-muted active:opacity-70">
            Hosting an event? Post it
          </Link>
          <ReportEventButton eventId={e.id} eventName={e.event_name} />
        </div>
      </div>

      {/* Not a tab route, so no bottom nav here — the bar sits on the safe area. */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-background/95 backdrop-blur px-gutter pt-3"
        style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}
      >
        <div className="flex gap-3 max-w-md mx-auto">
          <ShareEventButton
            eventId={e.id}
            eventName={e.event_name}
            url={eventUrl(e.id)}
            text={shareText}
            primary={!hasTickets && !ended}
            className="flex-1"
          />
          {hasTickets && (
            <TicketLink
              href={e.ticket_link!}
              eventId={e.id}
              eventName={e.event_name}
              hasPrice={!!e.price}
              className="flex-1 h-12 inline-flex items-center justify-center gap-2 rounded-full bg-accent text-black text-[15px] font-bold active:scale-[0.98] transition-transform"
            >
              <Ticket size={18} aria-hidden />
              Tickets
            </TicketLink>
          )}
        </div>
      </div>
    </main>
  );
}
