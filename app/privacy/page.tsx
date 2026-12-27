import type { Metadata } from "next";
import MarkdownPage from "@/components/legal/MarkdownPage";

/** Privacy Policy — static page; the text lives in privacy.md next to this file. */

export const metadata: Metadata = {
  title: "Privacy Policy · Find Your Night",
};

export const dynamic = "force-static";

export default function PrivacyPage() {
  return <MarkdownPage file="app/privacy/privacy.md" />;
}
