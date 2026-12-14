"use client";

import { ButtonHTMLAttributes } from "react";

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
}

/**
 * Selectable pill — filters, time switchers (Now / Tonight / Weekend),
 * preference pickers. Active = solid green (the one CTA/active color).
 *
 * Visually 36px tall, but the ::after overlay extends the hit area to 44px
 * so it still meets the tap-target rule without looking chunky.
 */
export default function Chip({ active = false, className = "", children, type = "button", ...rest }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={active}
      className={`relative inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full text-[13px] font-semibold whitespace-nowrap transition-colors active:scale-95 after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] ${
        active
          ? "bg-accent text-black"
          : "bg-surface border border-line text-muted hover:text-foreground"
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
