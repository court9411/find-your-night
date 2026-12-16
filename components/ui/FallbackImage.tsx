"use client";

import { ImgHTMLAttributes, useState } from "react";
import { FALLBACK_STYLES, FallbackCategory, FallbackHints, fallbackCategory } from "@/lib/fallbackImages";
import { shortName } from "@/lib/shortName";

type TileSize = "thumb" | "card" | "hero";

interface Props extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> {
  src: string | null | undefined;
  /** Venue/event name — shown on the fallback tile. */
  name: string;
  /** Pass a category directly, or hints to derive one. */
  category?: FallbackCategory;
  hints?: FallbackHints;
  /** Sizing/shape classes — applied to the <img> or, on fallback, the tile. */
  className?: string;
  /** Extra classes for the tile only (e.g. a fixed aspect ratio where the img is h-auto). */
  fallbackClassName?: string;
  /** Text scale on the tile. */
  size?: TileSize;
  /** Fired when the image fails to load (e.g. to hide a photo credit). */
  onLoadError?: () => void;
}

// Padding lives on a wrapper: on the clamped element itself, the next line
// would peek out through the bottom padding (line-clamp clips at the padding box).
const NAME_PAD: Record<TileSize, string> = { thumb: "p-1.5", card: "p-3", hero: "p-4" };
const NAME_CLASS: Record<TileSize, string> = {
  thumb: "text-[10px] leading-tight font-semibold line-clamp-3 text-center",
  card: "text-card-title line-clamp-2",
  hero: "text-section line-clamp-2",
};
// Roughly what fits in the clamped lines at each size — longer names get
// their subtitle/city/aside dropped first so the clamp rarely has to cut.
const NAME_MAX: Record<TileSize, number> = { thumb: 24, card: 36, hero: 48 };

/**
 * Every venue/event image goes through this. No image, or an image that
 * fails to load (expired Google photo, deleted flyer) → a designed gradient
 * tile with the name. Never a broken-image icon, never an empty box.
 */
export default function FallbackImage({
  src,
  name,
  category,
  hints,
  className = "",
  fallbackClassName = "",
  size = "card",
  alt = "",
  loading = "lazy",
  onLoadError,
  ...imgProps
}: Props) {
  // Track the failed URL (not a boolean) so a new src gets a fresh try.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  // Same idea for loading: a pulsing surface until *this* src has painted
  // (venue photos now come through /api/place-photo, a server round trip).
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const usable = !!src && src.trim() !== "" && failedSrc !== src;

  if (usable) {
    const pending = loadedSrc !== src;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src!}
        alt={alt}
        loading={loading}
        // An image that finished (or failed) before hydration never fires
        // onLoad/onError — catch both here.
        ref={(el) => {
          if (!pending || !el?.complete) return;
          if (el.naturalWidth > 0) {
            setLoadedSrc(src!);
          } else {
            setFailedSrc(src!);
            onLoadError?.();
          }
        }}
        onLoad={() => setLoadedSrc(src!)}
        onError={() => {
          setFailedSrc(src!);
          onLoadError?.();
        }} className={`${className}${pending ? " bg-surface animate-pulse" : ""}`} {...imgProps} />
    );
  }

  const style = FALLBACK_STYLES[category ?? fallbackCategory(hints)];
  return (
    <div
      aria-hidden
      className={`${className} ${fallbackClassName} flex ${size === "thumb" ? "items-center justify-center" : "items-end"} overflow-hidden`}
      style={{ background: style.background }}
    >
      <span className={`${NAME_PAD[size]} min-w-0`}>
        <span className={`${NAME_CLASS[size]} text-white/90 break-words`}>{shortName(name, NAME_MAX[size])}</span>
      </span>
    </div>
  );
}
