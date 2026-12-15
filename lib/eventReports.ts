/**
 * Event reports ("Report" on /event/[id] → /admin Reports tab).
 *
 * Backed by public.event_reports, which the DB session creates (see the
 * Task 9 summary for the spec). Until it exists the API answers 503 and the
 * admin tab says so — nothing pretends a report was saved.
 */

export const REPORT_REASONS = [
  { value: "wrong_info", label: "Wrong date, time or details" },
  { value: "not_happening", label: "Cancelled or not happening" },
  { value: "spam", label: "Spam or fake" },
  { value: "offensive", label: "Offensive or unsafe" },
  { value: "other", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];
export type ReportStatus = "open" | "resolved" | "dismissed";

export const REPORT_DETAILS_MAX = 500;
/** Per reporter (user or anon id), across all events. */
export const REPORTS_PER_HOUR = 10;

export const reportReasonLabel = (r: string) => REPORT_REASONS.find((x) => x.value === r)?.label ?? r;
export const isReportReason = (r: unknown): r is ReportReason => REPORT_REASONS.some((x) => x.value === r);

/** PostgREST / Postgres "table doesn't exist" — the table hasn't been created yet. */
export function isMissingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || /event_reports/.test(error.message ?? "") && /does not exist|schema cache/.test(error.message ?? "");
}
