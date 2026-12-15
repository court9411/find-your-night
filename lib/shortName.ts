/**
 * Display-only short form of a venue/event name for tight spaces (map
 * labels, gradient name tiles). The full name still shows everywhere there
 * is room (rows, detail pages, aria-labels).
 *
 * Only trims names that are actually long, and only drops the parts people
 * don't need to recognise the place:
 *   "Shires' Rooftop (The View at Shires Garden)" → "Shires' Rooftop"
 *   "The Dinner Detective … Dinner Show - Cincinnati, OH" → "The Dinner Detective …"
 *   "Whitechapel - 20th Anniversary Tour" → "Whitechapel"
 */
const SHORT_ENOUGH = 22;
const MIN_HEAD = 3;

export function shortName(name: string, max = SHORT_ENOUGH): string {
  let s = name.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;

  // Trailing location tag: ", Cincinnati, OH" / " - Cincinnati, OH" / " in Cincinnati"
  s = s.replace(/\s*(?:[-–—|,]|\bin)\s*(?:Cincinnati|Cincy|Covington|Newport)(?:,?\s*(?:OH|KY|Ohio|Kentucky))?\s*$/i, "").trim();
  if (s.length <= max) return s;

  // Trailing parenthetical / bracketed aside
  const noParen = s.replace(/\s*[([][^)\]]*[)\]]\s*$/, "").trim();
  if (noParen.length >= MIN_HEAD) s = noParen;
  if (s.length <= max) return s;

  // "Headline - subtitle" / "Headline: subtitle" / "Headline | subtitle" → headline
  const head = s.split(/\s+[-–—|]\s+|:\s+/)[0].trim();
  if (head.length >= MIN_HEAD && head.length < s.length) s = head;
  return s;
}
