"use client";

import { useEffect, useRef, useState } from "react";
import { Share, X } from "lucide-react";
import { track } from "@/lib/analytics";
import {
  currentInstallPlatform,
  holdInstallPrompt,
  InstallPlatform,
  openInstallDialog,
  snoozeInstall,
} from "@/lib/installPrompt";

interface Props {
  /** True while the toast, SaveProgressPrompt or a sheet is up: wait our turn. */
  waiting: boolean;
  onDone: () => void;
}

/**
 * Last step after a check-in: put FYN on the home screen. iPhone has no
 * install event, so it gets the two manual steps; Chrome/Android gets a
 * one-tap Add. Mount it when the check-in posts — that also keeps
 * InstallPrompt away until this is finished.
 */
export default function AddToPhonePrompt({ waiting, onDone }: Props) {
  const [platform, setPlatform] = useState<InstallPlatform | null>(null);
  const [adding, setAdding] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => holdInstallPrompt(), []);

  // Decide once, when it's our turn.
  useEffect(() => {
    if (waiting || platform) return;
    const next = currentInstallPlatform();
    if (!next) {
      onDoneRef.current();
      return;
    }
    setPlatform(next);
    track("install_prompt_shown", { platform: next });
  }, [waiting, platform]);

  if (waiting || !platform) return null;

  function dismiss(reason?: "got_it") {
    track("install_prompt_dismissed", { platform, ...(reason && { reason }) });
    snoozeInstall();
    onDone();
  }

  async function add() {
    if (adding) return;
    setAdding(true);
    const outcome = await openInstallDialog();
    if (outcome === "dismissed") {
      dismiss();
      return;
    }
    if (outcome === "accepted") track("install_prompt_accepted", { platform });
    onDone();
  }

  return (
    <div
      className="fixed inset-x-0 z-[58] px-gutter animate-sheetUp"
      style={{ bottom: "calc(var(--nav-space, 0px) + 12px)" }}
      role="dialog"
      aria-label="Put FYN on your phone"
    >
      <div className="mx-auto max-w-md rounded-card border border-line bg-surface-2 p-4 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[15px] font-bold">Put FYN on your phone</p>
            <p className="mt-0.5 text-meta text-muted">See what&rsquo;s packed before you go out.</p>
          </div>
          <button
            type="button"
            onClick={() => dismiss()}
            aria-label="Not now"
            className="-mr-2 -mt-2 w-11 h-11 shrink-0 flex items-center justify-center text-muted"
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        {platform === "ios" && (
          <ol className="mt-3 flex flex-col gap-2 text-[14px] leading-snug">
            <li>
              1. Tap <span className="font-bold">Share</span>{" "}
              <Share size={16} className="inline-block align-[-2px]" aria-hidden /> (if you don&rsquo;t see it, tap ••• first)
            </li>
            <li>
              2. Tap <span className="font-bold">Add to Home Screen</span>
            </li>
          </ol>
        )}
        <button
          type="button"
          onClick={platform === "ios" ? () => dismiss("got_it") : add}
          disabled={adding}
          className="mt-3 w-full h-11 rounded-full bg-accent text-black text-[15px] font-bold active:scale-[0.98] transition-transform"
        >
          {platform === "ios" ? "Got it" : "Add"}
        </button>
      </div>
    </div>
  );
}
