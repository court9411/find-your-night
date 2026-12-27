"use client";

import { Analytics } from "@vercel/analytics/react";
import { scrubVercelEvent } from "@/lib/analyticsScrub";

/**
 * Vercel <Analytics> with lat/lng/precise stripped from every event URL
 * (/results?lat=…&lng=… carries the user's GPS). A client wrapper because
 * beforeSend is a function and app/layout.tsx is a server component.
 */
export default function VercelAnalytics() {
  return <Analytics beforeSend={scrubVercelEvent} />;
}
