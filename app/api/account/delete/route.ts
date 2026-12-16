import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

/** Buckets we own. Anything outside these (Google photos, external flyers) is left alone. */
const OUR_BUCKETS = new Set(["visit-photos", "event-images", "venue-images", "avatars"]);

/**
 * Maps a Supabase Storage public URL to { bucket, path } — only for this
 * project's storage host and our buckets. Returns null for anything else.
 */
function toStorageObject(url: string): { bucket: string; path: string } | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.origin !== new URL(base).origin) return null;
  const match = parsed.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/);
  if (!match) return null;
  const bucket = decodeURIComponent(match[1]);
  const path = decodeURIComponent(match[2]);
  if (!OUR_BUCKETS.has(bucket) || !path) return null;
  return { bucket, path };
}

/**
 * Permanently deletes the signed-in user's account.
 *
 * Order matters: delete_user_data() scrubs photos/notes/coords from check-ins
 * and visits (those rows survive as anonymous crowd data) and returns the photo
 * URLs; then deleting the auth user cascades profile, saves, interactions and
 * swipes, and SET NULLs user_id on check-ins/visits.
 */
export async function POST() {
  // Identity comes from the session cookie only — never the request body.
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  const userId = user.id;

  const { data: photoUrls, error: rpcError } = await supabaseAdmin.rpc("delete_user_data", {
    p_user_id: userId,
  });
  if (rpcError) {
    console.error("delete_user_data failed:", rpcError.message);
    return NextResponse.json({ error: "Couldn't delete your account. Try again." }, { status: 500 });
  }

  // Storage cleanup is best-effort: a failed file delete must not leave the
  // user with a half-deleted account they can't retry from.
  const byBucket = new Map<string, string[]>();
  for (const url of (photoUrls as string[] | null) ?? []) {
    const obj = toStorageObject(url);
    if (!obj) continue;
    byBucket.set(obj.bucket, [...(byBucket.get(obj.bucket) ?? []), obj.path]);
  }
  // Avatars live under avatars/{userId}/ and aren't returned by the RPC.
  try {
    const { data: avatarFiles } = await supabaseAdmin.storage.from("avatars").list(userId);
    for (const f of avatarFiles ?? []) {
      byBucket.set("avatars", [...(byBucket.get("avatars") ?? []), `${userId}/${f.name}`]);
    }
  } catch (err) {
    console.error("Listing avatars failed:", err);
  }
  for (const [bucket, paths] of Array.from(byBucket)) {
    const { error } = await supabaseAdmin.storage.from(bucket).remove(paths);
    if (error) console.error(`Removing ${paths.length} file(s) from ${bucket} failed:`, error.message);
  }

  const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (deleteError) {
    console.error("auth.admin.deleteUser failed:", deleteError.message);
    return NextResponse.json({ error: "Couldn't delete your account. Try again." }, { status: 500 });
  }

  // The user (and its refresh tokens) is gone, so a server-side logout call
  // would fail; just clear the session cookies.
  await supabase.auth.signOut({ scope: "local" });

  return NextResponse.json({ ok: true });
}
