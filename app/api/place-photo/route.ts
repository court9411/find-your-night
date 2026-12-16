import { PLACE_PHOTO_NAME_RE, snapPhotoWidth } from "@/lib/placesRefresh";

/**
 * Venue photo proxy: /api/place-photo?name=places/{id}/photos/{ref}&w=800
 *
 * Resolves a fresh photoUri from Places API (New) with the server-only key
 * and streams the image bytes back. Streams rather than redirects: a cached
 * redirect would point at Google's short-lived signed URL and 403 later —
 * exactly the bug this replaces. The CDN cache (s-maxage) absorbs repeat
 * loads so each photo costs ~one Google call per day per edge region.
 *
 * Any failure returns a non-image error status; <FallbackImage> then shows the
 * designed tile. Failures get a short cache so a bad name isn't re-billed per view.
 */
export const dynamic = "force-dynamic";

const SUCCESS_CACHE = "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800";
const FAILURE_CACHE = "public, max-age=300, s-maxage=300";

function fail(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": FAILURE_CACHE } });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") ?? "";
  // Only real photo resource names — keeps this from being an open proxy
  // that bills arbitrary Places calls to our key.
  if (!PLACE_PHOTO_NAME_RE.test(name)) return fail(400);
  const width = snapPhotoWidth(Number(params.get("w")));

  const apiKey = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!apiKey) return fail(500);

  try {
    const meta = await fetch(
      `https://places.googleapis.com/v1/${name}/media?maxWidthPx=${width}&skipHttpRedirect=true`,
      { headers: { "X-Goog-Api-Key": apiKey }, cache: "no-store" }
    );
    if (!meta.ok) return fail(meta.status === 400 || meta.status === 404 ? 404 : 502);

    const { photoUri } = (await meta.json()) as { photoUri?: string };
    if (!photoUri || !/^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//.test(photoUri)) return fail(502);

    const image = await fetch(photoUri, { cache: "no-store" });
    const contentType = image.headers.get("content-type") ?? "";
    if (!image.ok || !image.body || !contentType.startsWith("image/")) return fail(502);

    return new Response(image.body, {
      status: 200,
      headers: { "Content-Type": contentType, "Cache-Control": SUCCESS_CACHE },
    });
  } catch (err) {
    console.error("place-photo proxy error:", err);
    return fail(502);
  }
}
