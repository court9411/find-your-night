"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { NAV_SPACE } from "@/lib/navConstants";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Only on Tonight: Map, Plan and Add have their own bottom bars/sheets
// that this would cover. Never the moment the page opens.
const SHOW_ON = "/results";
const SHOW_AFTER_MS = 8000;
// UI nicety only (not auth/form state), so localStorage is fine here.
const DISMISSED_KEY = "fyn:installDismissedAt";
const SNOOZE_DAYS = 14;

function snoozed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISSED_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < SNOOZE_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/** "Add to home screen" nudge (browsers that fire beforeinstallprompt — Chrome/Android). */
export default function InstallPrompt() {
  const pathname = usePathname();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    function handleBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    }
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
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
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {}
  }

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (outcome === "dismissed") dismiss();
    else setHidden(true);
  }

  if (!deferredPrompt || !ready || hidden || pathname !== SHOW_ON || snoozed()) return null;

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
