"use client";

import Link from "next/link";
import { usePicksHref } from "@/lib/usePicksHref";

interface Props {
  children: React.ReactNode;
  className?: string;
  /** Accessible name when the link is icon-only. */
  ariaLabel?: string;
}

/**
 * A Link to the Picks tab (see usePicksHref) — drop-in replacement for any
 * "Home" or "Back to app" affordance, including inside server components.
 */
export default function PicksLink({ children, className, ariaLabel }: Props) {
  const href = usePicksHref();
  return (
    <Link href={href} className={className} aria-label={ariaLabel}>
      {children}
    </Link>
  );
}
