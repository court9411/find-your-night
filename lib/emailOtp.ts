import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isAnonymousUser } from "@/lib/authUser";

/**
 * Email + 6-digit code, for every sign-in prompt (login page, save modal,
 * onboarding). An anonymous user (checked in without an account) gets the
 * email LINKED to the same user id via updateUser, so their check-ins and
 * points carry over. If that email already belongs to an account, we sign
 * into that account instead; the anonymous check-ins stay on the old id.
 */
export type EmailCodeMode = "signin" | "link";

export async function sendEmailCode(
  supabase: SupabaseClient,
  email: string
): Promise<{ mode: EmailCodeMode; error: string | null }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isAnonymousUser(user)) {
    const { error } = await supabase.auth.updateUser({ email });
    if (!error) return { mode: "link", error: null };
    const taken = error.code === "email_exists" || /already (been )?registered|already exists/i.test(error.message);
    if (!taken) return { mode: "link", error: error.message };
    // Returning user: fall through and sign into their existing account.
  }

  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  return { mode: "signin", error: error?.message ?? null };
}

export async function verifyEmailCode(
  supabase: SupabaseClient,
  email: string,
  token: string,
  mode: EmailCodeMode
): Promise<{ user: User | null; error: string | null }> {
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: mode === "link" ? "email_change" : "email",
  });
  if (error || !data.user) return { user: null, error: error?.message ?? "Couldn't verify the code." };
  return { user: data.user, error: null };
}

/**
 * Linking an email to an anonymous user sends Supabase's "Confirm your new
 * email address" email. Today that template has a link, not a 6-digit code:
 * tapping it confirms server-side (same user id, is_anonymous → false). Back
 * in the app, refreshing the session picks that up.
 */
export async function confirmEmailLinked(supabase: SupabaseClient): Promise<User | null> {
  const { data, error } = await supabase.auth.refreshSession();
  const user = data?.user ?? null;
  return !error && user && !user.is_anonymous && user.email ? user : null;
}
