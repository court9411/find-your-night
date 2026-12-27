import type { Metadata } from "next";
import MarkdownPage from "@/components/legal/MarkdownPage";

/** Giveaway official rules (printed signs link here) — static page; the text lives in rules.md next to this file. */

export const metadata: Metadata = {
  title: "Giveaway Official Rules · Find Your Night",
};

export const dynamic = "force-static";

export default function RulesPage() {
  return <MarkdownPage file="app/rules/rules.md" />;
}
