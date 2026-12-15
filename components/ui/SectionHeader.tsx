import Link from "next/link";
import { ReactNode } from "react";

interface SectionHeaderProps {
  title: ReactNode;
  /** Only pass when a fuller list actually exists. */
  seeMoreHref?: string;
  seeMoreLabel?: string;
  className?: string;
}

export default function SectionHeader({ title, seeMoreHref, seeMoreLabel = "See more", className = "" }: SectionHeaderProps) {
  return (
    <div className={`flex items-baseline justify-between gap-3 px-gutter ${className}`}>
      <h2 className="text-section text-foreground">{title}</h2>
      {seeMoreHref && (
        <Link
          href={seeMoreHref}
          className="shrink-0 -my-3 py-3 min-h-11 inline-flex items-center text-meta font-semibold text-accent active:opacity-70"
        >
          {seeMoreLabel} →
        </Link>
      )}
    </div>
  );
}
