import { useSyncExternalStore } from "react";

/**
 * Shared state for the two "add FYN to your home screen" prompts:
 * InstallPrompt (Tonight, after a delay) and AddToPhonePrompt (after a
 * check-in). One saved browser event, one snooze, never both on screen.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallPlatform = "ios" | "android";

// UI nicety only (not auth/form state), so localStorage is fine here.
const DISMISSED_KEY = "fyn:installDismissedAt";
const SNOOZE_MS = 14 * 86_400_000;

let savedEvent: BeforeInstallPromptEvent | null = null;
let held = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Saves the browser's install event for later. Mounted once, by InstallPrompt. */
export function captureInstallEvent(): () => void {
  function save(e: Event) {
    e.preventDefault();
    savedEvent = e as BeforeInstallPromptEvent;
    emit();
  }
  window.addEventListener("beforeinstallprompt", save);
  return () => window.removeEventListener("beforeinstallprompt", save);
}

/** The saved install event, or null (always null on iPhone). */
export function useInstallEvent(): BeforeInstallPromptEvent | null {
  return useSyncExternalStore(subscribe, () => savedEvent, () => null);
}

/** Opens the browser's own install dialog. Null if there was nothing to open. */
export async function openInstallDialog(): Promise<"accepted" | "dismissed" | null> {
  const event = savedEvent;
  if (!event) return null;
  try {
    await event.prompt();
    return (await event.userChoice).outcome;
  } catch {
    return null;
  } finally {
    // An install event only works once.
    savedEvent = null;
    emit();
  }
}

/** Keeps InstallPrompt off screen while the after-check-in prompts run. */
export function holdInstallPrompt(): () => void {
  held = true;
  emit();
  return () => {
    held = false;
    emit();
  };
}

export function useInstallPromptHeld(): boolean {
  return useSyncExternalStore(subscribe, () => held, () => false);
}

export function installSnoozed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISSED_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < SNOOZE_MS;
  } catch {
    return false;
  }
}

export function snoozeInstall(): void {
  try {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
  } catch {}
}

const IOS = /iPhone|iPad|iPod/;
// Instagram, Facebook/Messenger, TikTok: their browsers can't add to the home screen.
const IN_APP_BROWSER = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|BytedanceWebview|trill_/i;

/** Which version of the prompt fits this browser, or null for none. */
export function pickInstallPlatform(env: {
  userAgent: string;
  standalone: boolean;
  snoozed: boolean;
  hasInstallEvent: boolean;
}): InstallPlatform | null {
  if (env.standalone || env.snoozed || IN_APP_BROWSER.test(env.userAgent)) return null;
  if (IOS.test(env.userAgent)) return "ios";
  // Android, plus desktop Chrome/Edge: only when the browser offered an install.
  return env.hasInstallEvent ? "android" : null;
}

export function currentInstallPlatform(): InstallPlatform | null {
  return pickInstallPlatform({
    userAgent: navigator.userAgent,
    standalone:
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    snoozed: installSnoozed(),
    hasInstallEvent: savedEvent != null,
  });
}
