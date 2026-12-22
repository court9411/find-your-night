import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "./simpleMarkdown";

describe("parseMarkdown", () => {
  it("headings, paragraphs (joined lines) and both list kinds", () => {
    const md = "# Official Rules\n\nNo purchase\nnecessary.\n\n## Prizes\n- One $25 card\n- Another\n\n1. First\n2. Second";
    expect(parseMarkdown(md)).toEqual([
      { type: "heading", level: 1, content: [{ type: "text", text: "Official Rules" }] },
      { type: "paragraph", content: [{ type: "text", text: "No purchase necessary." }] },
      { type: "heading", level: 2, content: [{ type: "text", text: "Prizes" }] },
      { type: "list", ordered: false, items: [[{ type: "text", text: "One $25 card" }], [{ type: "text", text: "Another" }]] },
      { type: "list", ordered: true, items: [[{ type: "text", text: "First" }], [{ type: "text", text: "Second" }]] },
    ]);
  });

  it("handles CRLF and indented list continuations", () => {
    const blocks = parseMarkdown("- one\r\n  more\r\n- two");
    expect(blocks).toEqual([{ type: "list", ordered: false, items: [[{ type: "text", text: "one more" }], [{ type: "text", text: "two" }]] }]);
  });

  it("never passes HTML through as markup", () => {
    expect(parseMarkdown("<script>x</script>")).toEqual([{ type: "paragraph", content: [{ type: "text", text: "<script>x</script>" }] }]);
  });
});

describe("parseInline autolinks", () => {
  it("bare URLs and emails become links; trailing punctuation stays text", () => {
    expect(parseInline("Form at https://forms.gle/abc123. Questions: hi@example.com.")).toEqual([
      { type: "text", text: "Form at " },
      { type: "link", text: "https://forms.gle/abc123", href: "https://forms.gle/abc123" },
      { type: "text", text: ". Questions: " },
      { type: "link", text: "hi@example.com", href: "mailto:hi@example.com" },
      { type: "text", text: "." },
    ]);
  });

  it("leaves a plain domain like FindYourNight.app as text", () => {
    expect(parseInline("on FindYourNight.app.")).toEqual([{ type: "text", text: "on FindYourNight.app." }]);
  });
});

describe("parseInline", () => {
  it("bold and links among text", () => {
    expect(parseInline("See **Section 5** and our [privacy policy](/privacy).")).toEqual([
      { type: "text", text: "See " },
      { type: "bold", text: "Section 5" },
      { type: "text", text: " and our " },
      { type: "link", text: "privacy policy", href: "/privacy" },
      { type: "text", text: "." },
    ]);
  });
});
