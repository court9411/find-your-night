import posthog from "posthog-js";

type EventName =
  | "event_card_clicked"
  | "event_detail_viewed"
  | "ticket_link_clicked"
  | "event_liked"
  | "event_shared"
  | "submit_started"
  | "submit_completed"
  | "submit_abandoned"
  | "location_granted"
  | "location_denied"
  | "results_viewed"
  | "onboarding_started"
  | "onboarding_completed"
  | "onboarding_skipped"
  | "visit_prompt_shown"
  | "visit_prompt_declined"
  | "visit_survey_started"
  | "visit_survey_abandoned"
  | "visit_survey_completed"
  // Redesign launch set (Task 11)
  | "app_opened"
  | "time_window_changed"
  | "card_tapped"
  | "item_saved"
  | "item_unsaved"
  | "map_opened"
  | "map_filter_changed"
  | "map_pin_tapped"
  | "map_report_first_tapped"
  | "checkin_started"
  | "checkin_completed"
  | "checkin_anon_signin_failed"
  | "save_progress_shown"
  | "save_progress_linked"
  | "save_progress_dismissed"
  | "install_prompt_shown"
  | "install_prompt_accepted"
  | "install_prompt_dismissed"
  | "picker_completed"
  | "plan_shuffled"
  | "plan_shared"
  | "venue_submitted"
  | "location_primer_shown"
  | "location_primer_accepted"
  | "location_primer_declined"
  | "account_deleted";

export function track(event: EventName, properties?: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  try {
    posthog.capture(event, properties);
  } catch {
    // never break the app for analytics
  }
}

/** Unlinks this device from the identified PostHog person (call after sign-out / deletion). */
export function resetAnalytics() {
  if (typeof window === "undefined") return;
  try {
    posthog.reset();
  } catch {
    // never break the app for analytics
  }
}
