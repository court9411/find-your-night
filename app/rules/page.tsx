import { readFileSync } from "fs";
import path from "path";
import Link from "next/link";
import type { Metadata } from "next";
import { Block, Inline, parseMarkdown } from "@/lib/simpleMarkdown";

/**
 * Giveaway official rules — printed signs link here, so it's a plain static
 * page: the text lives in rules.md next to this file and is rendered at
 * build time. No database, no client JS.
 */

export const metadata: Metadata = {
  title: "Giveaway Official Rules · Find Your Night",
};

export const dynamic = "force-static";

function readRules(): Block[] {
  return parseMarkdown(readFileSync(path.join(process.cwd(), "app/rules/rules.md"), "utf8"));
}

function safeHref(href: string): string | null {
  return /^(https?:|mailto:|\/)/i.test(href) ? href : null;
}

function Inlines({ content }: { content: Inline[] }) {
  return (
    <>
      {content.map((part, i) => {
        if (part.type === "bold") return <strong key={i} className="font-semibold text-foreground">{part.text}</strong>;
        if (part.type === "text") return <span key={i}>{part.text}</span>;
        const href = safeHref(part.href);
        if (!href) return <span key={i}>{part.text}</span>;
        const className = "font-semibold text-foreground underline underline-offset-2";
        return href.startsWith("/") ? (
          <Link key={i} href={href} className={className}>{part.text}</Link>
        ) : (
          <a key={i} href={href} className={className} target="_blank" rel="noopener noreferrer">{part.text}</a>
        );
      })}
    </>
  );
}

function RulesBlock({ block }: { block: Block }) {
  if (block.type === "heading") {
    if (block.level === 1) return <h1 className="text-title text-foreground"><Inlines content={block.content} /></h1>;
    if (block.level === 2) return <h2 className="text-section text-foreground pt-3"><Inlines content={block.content} /></h2>;
    return <h3 className="text-card-title text-foreground pt-1"><Inlines content={block.content} /></h3>;
  }
  if (block.type === "paragraph") return <p><Inlines content={block.content} /></p>;
  const ListTag = block.ordered ? "ol" : "ul";
  return (
    <ListTag className={`${block.ordered ? "list-decimal" : "list-disc"} pl-5 flex flex-col gap-1.5 marker:text-muted`}>
      {block.items.map((item, i) => (
        <li key={i}><Inlines content={item} /></li>
      ))}
    </ListTag>
  );
}

export default function RulesPage() {
  const blocks = readRules();
  return (
    <main className="min-h-screen max-w-2xl mx-auto px-gutter pt-[calc(env(safe-area-inset-top)+20px)] pb-[calc(env(safe-area-inset-bottom)+40px)]">
      <Link href="/results" className="inline-flex items-center min-h-11 -my-2 font-script text-2xl text-neon-pink">
        Find Your Night
      </Link>
      <article className="mt-4 flex flex-col gap-3 text-[15px] leading-relaxed text-muted">
        {blocks.map((block, i) => (
          <RulesBlock key={i} block={block} />
        ))}
      </article>
    </main>
  );
}
