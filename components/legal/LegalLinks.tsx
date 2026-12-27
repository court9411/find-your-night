import Link from "next/link";

/** Terms · Privacy · Giveaway Rules — footer links at the bottom of Profile. */
const LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/rules", label: "Giveaway Rules" },
];

export default function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={`flex flex-wrap items-center justify-center gap-x-1 ${className}`}>
      {LINKS.map((l, i) => (
        <span key={l.href} className="flex items-center">
          {i > 0 && <span aria-hidden="true" className="text-muted">·</span>}
          <Link href={l.href} className="inline-flex items-center h-11 px-2 text-meta text-muted underline underline-offset-4 active:opacity-70">
            {l.label}
          </Link>
        </span>
      ))}
    </nav>
  );
}
