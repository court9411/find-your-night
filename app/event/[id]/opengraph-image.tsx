import { ImageResponse } from "next/og";
import { absoluteWhen, eventPlaceLine, loadPublicEvent } from "@/lib/eventShare";
import { shortCover } from "@/lib/feedFormat";

/**
 * Link-preview card for /event/[id] (iMessage, Instagram DMs, WhatsApp…):
 * the flyer on the left, name / date / venue on the right. Flyers are
 * usually portrait, so cropping one to 1.91:1 would cut off the details —
 * this keeps the whole flyer visible. No flyer (or one that won't load) →
 * the same gradient the in-app fallback tile uses.
 */

export const alt = "Event on Find Your Night";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#09090F";
const MUTED = "#B9B9C7";
const PINK = "#FF4FD8";
const FALLBACK_GRADIENT = "linear-gradient(135deg, #2a1747 0%, #5a1d4f 50%, #0f3b2a 100%)";
const FLYER_W = 450;

async function fetchWithTimeout(url: string, ms: number): Promise<Response | null> {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(ms), cache: "no-store" });
  } catch {
    return null;
  }
}

/** Satori only reliably draws PNG/JPEG; anything else (or a dead Google URL) → no flyer. */
async function flyerDataUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  const res = await fetchWithTimeout(url, 3500);
  if (!res || !res.ok) return null;
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (type !== "image/jpeg" && type !== "image/png") return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 6 * 1024 * 1024) return null;
  return `data:${type};base64,${buf.toString("base64")}`;
}

let boldFont: ArrayBuffer | null | undefined;
/** Inter ExtraBold for the title; falls back to the bundled font if Google Fonts is unreachable. */
async function loadBoldFont(): Promise<ArrayBuffer | null> {
  if (boldFont !== undefined) return boldFont;
  try {
    const css = await (
      await fetchWithTimeout("https://fonts.googleapis.com/css2?family=Inter:wght@800&display=swap", 2500)
    )?.text();
    const src = css?.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
    const font = src ? await (await fetchWithTimeout(src, 2500))?.arrayBuffer() : null;
    boldFont = font ?? null;
  } catch {
    boldFont = null;
  }
  return boldFont;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export default async function Image({ params }: { params: { id: string } }) {
  const p = await loadPublicEvent(params.id);
  const [flyer, font] = await Promise.all([flyerDataUrl(p?.event.image_url ?? null), loadBoldFont()]);

  const name = p ? clip(p.event.event_name, 70) : "Find Your Night";
  const when = p ? (p.ended ? "This event has ended" : p.recurrence ? `${p.recurrence} · ${absoluteWhen(p.date, p.start)}` : absoluteWhen(p.date, p.start)) : "";
  const place = p ? eventPlaceLine(p.event) : null;
  const cover = p ? shortCover(p.event.price) : null;
  const titleSize = name.length > 45 ? 54 : 66;

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: BG, color: "white" }}>
        <div
          style={{
            display: "flex",
            width: FLYER_W,
            height: "100%",
            alignItems: "center",
            justifyContent: "center",
            background: flyer ? "#000" : FALLBACK_GRADIENT,
          }}
        >
          {flyer ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={flyer} alt="" width={FLYER_W} height={630} style={{ objectFit: "contain", width: FLYER_W, height: 630 }} />
          ) : (
            <div style={{ display: "flex", padding: 40, fontSize: 44, fontFamily: font ? "Inter" : undefined, textAlign: "center" }}>
              {clip(name, 50)}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "56px 60px", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 30, color: PINK, fontFamily: font ? "Inter" : undefined }}>Find Your Night</div>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {when && <div style={{ display: "flex", fontSize: 34, color: "white" }}>{when}</div>}
            <div
              style={{
                display: "flex",
                fontSize: titleSize,
                lineHeight: 1.08,
                letterSpacing: "-0.02em",
                fontFamily: font ? "Inter" : undefined,
              }}
            >
              {name}
            </div>
            {place && <div style={{ display: "flex", fontSize: 32, color: MUTED }}>{clip(place, 48)}</div>}
          </div>

          <div style={{ display: "flex", height: 52 }}>
            {cover && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "0 22px",
                  borderRadius: 999,
                  border: "2px solid #262633",
                  background: "#14141D",
                  fontSize: 28,
                  color: "white",
                }}
              >
                {cover}
              </div>
            )}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: font ? [{ name: "Inter", data: font, weight: 800, style: "normal" }] : undefined,
    }
  );
}
