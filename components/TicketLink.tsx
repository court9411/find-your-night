"use client";

import { track } from "@/lib/analytics";

interface Props {
  href: string;
  eventId: string;
  eventName: string;
  hasPrice: boolean;
  className?: string;
  children?: React.ReactNode;
}

export default function TicketLink({
  href,
  eventId,
  eventName,
  hasPrice,
  className = "text-sm text-accent underline underline-offset-4",
  children = "Tickets / Details",
}: Props) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={() => track("ticket_link_clicked", { event_id: eventId, event_name: eventName, has_price: hasPrice })}
    >
      {children}
    </a>
  );
}
