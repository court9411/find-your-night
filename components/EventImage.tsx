"use client";

import { useState } from "react";
import FallbackImage from "@/components/ui/FallbackImage";

interface EventImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  /** Tile shape when there's no usable flyer (the img itself is often h-auto). */
  fallbackClassName?: string;
  tags?: string[] | null;
}

/**
 * Event flyer with tap-to-enlarge. No flyer, or one that fails to load →
 * the designed name tile (no lightbox — there's nothing to enlarge).
 */
export default function EventImage({ src, alt, className, fallbackClassName = "aspect-[4/5]", tags }: EventImageProps) {
  const [open, setOpen] = useState(false);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const zoomable = !!src && failedSrc !== src;

  return (
    <>
      <FallbackImage
        src={src}
        name={alt}
        hints={{ kind: "event", tags }}
        alt={alt}
        size="hero"
        className={`${className ?? ""} ${zoomable ? "cursor-pointer" : ""}`}
        fallbackClassName={fallbackClassName}
        onLoadError={() => setFailedSrc(src ?? null)}
        onClick={zoomable ? () => setOpen(true) : undefined}
        role={zoomable ? "button" : undefined}
        tabIndex={zoomable ? 0 : undefined}
        onKeyDown={(e) => {
          if (zoomable && (e.key === "Enter" || e.key === " ")) setOpen(true);
        }}
      />

      {open && zoomable && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setOpen(false)}
        >
          <button
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="absolute top-4 right-4 text-white text-3xl leading-none w-10 h-10 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          >
            ×
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src!}
            alt={alt}
            className="max-w-[92vw] max-h-[92vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
