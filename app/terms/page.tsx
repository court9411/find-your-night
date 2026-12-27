import type { Metadata } from "next";
import MarkdownPage from "@/components/legal/MarkdownPage";

/** Terms of Service — static page; the text lives in terms.md next to this file. */

export const metadata: Metadata = {
  title: "Terms of Service · Find Your Night",
};

export const dynamic = "force-static";

export default function TermsPage() {
  return <MarkdownPage file="app/terms/terms.md" />;
}
