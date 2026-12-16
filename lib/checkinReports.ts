/**
 * "Report" on a check-in → public.checkin_reports. One report per user per
 * check-in, never your own (RLS). At 3 reports a DB trigger sets
 * venue_checkins.hidden, which drops it from every live read.
 */
export const CHECKIN_REPORT_REASONS = [
  { value: "not_there", label: "They weren't really there" },
  { value: "wrong_crowd", label: "Crowd level is wrong" },
  { value: "inappropriate", label: "Inappropriate photo or content" },
  { value: "spam", label: "Spam or fake" },
] as const;

export type CheckinReportReason = (typeof CHECKIN_REPORT_REASONS)[number]["value"];

export const isCheckinReportReason = (r: unknown): r is CheckinReportReason =>
  CHECKIN_REPORT_REASONS.some((x) => x.value === r);
