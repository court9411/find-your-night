import Link from "next/link";

export default function HostEventLink({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/submit"
      className={`inline-flex items-center h-11 px-2 text-meta text-muted hover:text-foreground transition-colors ${className}`}
    >
      Hosting an event? →
    </Link>
  );
}
