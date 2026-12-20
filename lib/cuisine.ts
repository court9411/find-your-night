/**
 * Cuisine bucket for "Eat & drink" variety, from Google Places `types`.
 *
 * Most stored venues only carry generic types ("restaurant", "cafe",
 * "bar"), so the bucket is the most specific type we have — any
 * "*_restaurant" (mexican, american, taco…) or a specific food/drink type —
 * falling back to the generic one. Two plain "restaurant" venues count as
 * the same bucket; a "mexican_restaurant" is its own.
 */
const SPECIFIC_TYPES = new Set([
  "cafe",
  "coffee_shop",
  "bakery",
  "sandwich_shop",
  "deli",
  "meal_takeaway",
  "wine_bar",
  "cocktail_bar",
  "brewery",
  "pub",
  "irish_pub",
  "gastropub",
  "sports_bar",
  "bar_and_grill",
]);
const GENERIC_ORDER = ["restaurant", "bar", "food"];

export function cuisineKey(types: string[] | null | undefined): string {
  const list = types ?? [];
  const specific = list.find((t) => (t.endsWith("_restaurant") && t !== "restaurant") || SPECIFIC_TYPES.has(t));
  if (specific) return specific;
  return GENERIC_ORDER.find((g) => list.includes(g)) ?? "other";
}

/** Keeps the input order, dropping items once their key has `max` already. */
export function capPerKey<T>(items: T[], key: (item: T) => string, max: number): T[] {
  const counts = new Map<string, number>();
  return items.filter((item) => {
    const k = key(item);
    const n = counts.get(k) ?? 0;
    if (n >= max) return false;
    counts.set(k, n + 1);
    return true;
  });
}
