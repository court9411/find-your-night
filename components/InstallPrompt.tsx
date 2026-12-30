"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import {
  captureInstallEvent,
  installSnoozed,
  openInstallDialog,
  snoozeInstall,
  useInstallEvent,
  useInstallPromptHeld,
} from "@/lib/installPrompt";
import { NAV_SPACE } from "@/lib/navConstants";

// Only on Tonight: Map, Plan and Add have their own bottom bars/sheets
// that this would cover. Never the moment the page opens.
const SHOW_ON = "/results";
const SHOW_AFTER_MS = 8000;

/** "Add to home screen" nudge (browsers that fire beforeinstallprompt — Chrome/Android). */
export default function InstallPrompt() {
  const pathname = usePathname();
  const installEvent = useInstallEvent();
  // The after-check-in prompts are up (or about to be): one prompt at a time.
  const held = useInstallPromptHeld();
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    return captureInstallEvent();
  }, []);

  // Restart the delay each time they land on Tonight.
  useEffect(() => {
    setReady(false);
    if (pathname !== SHOW_ON) return;
    const t = setTimeout(() => setReady(true), SHOW_AFTER_MS);
    return () => clearTimeout(t);
  }, [pathname]);

  function dismiss() {
    setHidden(true);
    snoozeInstall();
  }

  async function handleInstall() {
    const outcome = await openInstallDialog();
    if (outcome === "dismissed") dismiss();
    else setHidden(true);
  }

  if (!installEvent || held || !ready || hidden || pathname !== SHOW_ON || installSnoozed()) return null;

  return (
    <div
      role="dialog"
      aria-label="Install Find Your Night"
      className="fixed left-1/2 -translate-x-1/2 z-50 w-[calc(100%_-_32px)] max-w-sm"
      style={{ bottom: `calc(${NAV_SPACE} + 12px)` }}
    >
      <div className="animate-fadeUp flex items-center gap-2 rounded-card bg-surface-2 border border-line pl-4 pr-1 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
        <p className="flex-1 min-w-0 text-[14px] leading-snug">Add Find Your Night to your home screen</p>
        <button
          type="button"
          onClick={handleInstall}
          className="shrink-0 h-11 px-4 rounded-full bg-accent text-black text-[14px] font-bold active:scale-95 transition-transform"
        >
          Add
        </button>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Not now"
          className="shrink-0 w-11 h-11 flex items-center justify-center rounded-full text-muted active:opacity-70"
        >
          <X size={18} aria-hidden />
        </button>
      </div>
    </div>
  );
}
