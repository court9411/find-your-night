import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Server-only: is this signed-in user an app admin (user_profiles.is_admin)?
 * Read with the service role so it can't be spoofed from the client — never
 * trust an "I'm an admin" flag sent in a request body.
 */
export async function isAdminUser(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const { data, error } = await supabaseAdmin.from("user_profiles").select("is_admin").eq("id", userId).maybeSingle();
  if (error) {
    console.error("isAdminUser lookup failed:", error);
    return false;
  }
  return data?.is_admin === true;
}
