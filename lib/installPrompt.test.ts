import { describe, expect, it } from "vitest";
import { pickInstallPlatform } from "@/lib/installPrompt";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

const pick = (over: Partial<Parameters<typeof pickInstallPlatform>[0]> = {}) =>
  pickInstallPlatform({ userAgent: IPHONE, standalone: false, snoozed: false, hasInstallEvent: false, ...over });

describe("pickInstallPlatform", () => {
  it("shows the iPhone steps without an install event", () => {
    expect(pick()).toBe("ios");
  });

  it("needs a saved install event everywhere else", () => {
    expect(pick({ userAgent: ANDROID })).toBeNull();
    expect(pick({ userAgent: ANDROID, hasInstallEvent: true })).toBe("android");
  });

  it("stays away when already installed or recently dismissed", () => {
    expect(pick({ standalone: true })).toBeNull();
    expect(pick({ snoozed: true })).toBeNull();
  });

  it.each([
    ["Instagram", " Instagram 390.0.0.28.85"],
    ["Facebook", " [FBAN/FBIOS;FBAV/520.0.0.38.101;FBDV/iPhone16,1]"],
    ["Facebook Android", " [FB_IAB/FB4A;FBAV/520.0.0.38.101;]"],
    ["TikTok", " musical_ly_40.1.0 BytedanceWebview/d8a21c6"],
    ["TikTok (trill)", " trill_400100 AppName/trill"],
  ])("stays away inside %s's browser", (_name, suffix) => {
    expect(pick({ userAgent: IPHONE + suffix })).toBeNull();
    expect(pick({ userAgent: ANDROID + suffix, hasInstallEvent: true })).toBeNull();
  });
});
