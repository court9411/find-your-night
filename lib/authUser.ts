import type { SupabaseClient, User } from "@supabase/supabase-js";

/**
 * Anonymous sign-in (check-in without an account, e.g. the NYE bar-tent QR)
 * creates a real Supabase user with is_anonymous = true. It can check in and
 * earn points, but everywhere that needs a real account (saves, submitting,
 * reporting check-ins, the profile) treats it as logged out.
 */
export function isAccountUser(user: User | null | undefined): user is User {
  return !!user && !user.is_anonymous;
}

export function isAnonymousUser(user: User | null | undefined): user is User {
  return !!user && user.is_anonymous === true;
}

/** The signed-in user if it's a real account; null when logged out or anonymous. */
export async function getAccountUser(supabase: SupabaseClient): Promise<User | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return isAccountUser(user) ? user : null;
}
