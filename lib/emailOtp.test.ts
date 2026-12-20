import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isAccountUser, isAnonymousUser } from "@/lib/authUser";
import { confirmEmailLinked, sendEmailCode, verifyEmailCode } from "@/lib/emailOtp";

const anonUser = { id: "a1", is_anonymous: true } as User;
const realUser = { id: "r1", is_anonymous: false, email: "x@y.z" } as User;

function fakeClient(user: User | null, opts: { updateError?: { code?: string; message: string } } = {}) {
  const auth = {
    getUser: vi.fn().mockResolvedValue({ data: { user } }),
    updateUser: vi.fn().mockResolvedValue({ data: { user }, error: opts.updateError ?? null }),
    signInWithOtp: vi.fn().mockResolvedValue({ data: {}, error: null }),
    verifyOtp: vi.fn().mockResolvedValue({ data: { user: realUser }, error: null }),
    refreshSession: vi.fn().mockResolvedValue({ data: { user: { ...anonUser, is_anonymous: false, email: "x@y.z" } }, error: null }),
  };
  return { client: { auth } as unknown as SupabaseClient, auth };
}

describe("authUser", () => {
  it("anonymous users are not accounts", () => {
    expect(isAccountUser(anonUser)).toBe(false);
    expect(isAnonymousUser(anonUser)).toBe(true);
    expect(isAccountUser(realUser)).toBe(true);
    expect(isAccountUser(null)).toBe(false);
  });
});

describe("sendEmailCode", () => {
  it("links the email to an anonymous user (same id) instead of signing in", async () => {
    const { client, auth } = fakeClient(anonUser);
    const res = await sendEmailCode(client, "x@y.z");
    expect(res).toEqual({ mode: "link", error: null });
    expect(auth.updateUser).toHaveBeenCalledWith({ email: "x@y.z" });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it("falls back to signing in when the email already has an account", async () => {
    const { client, auth } = fakeClient(anonUser, { updateError: { code: "email_exists", message: "exists" } });
    const res = await sendEmailCode(client, "x@y.z");
    expect(res.mode).toBe("signin");
    expect(auth.signInWithOtp).toHaveBeenCalled();
  });

  it("logged-out visitors sign in as before", async () => {
    const { client, auth } = fakeClient(null);
    expect((await sendEmailCode(client, "x@y.z")).mode).toBe("signin");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});

describe("verifyEmailCode / confirmEmailLinked", () => {
  it("uses email_change for links and email for sign-in", async () => {
    const { client, auth } = fakeClient(anonUser);
    await verifyEmailCode(client, "x@y.z", "123456", "link");
    expect(auth.verifyOtp).toHaveBeenLastCalledWith({ email: "x@y.z", token: "123456", type: "email_change" });
    await verifyEmailCode(client, "x@y.z", "123456", "signin");
    expect(auth.verifyOtp).toHaveBeenLastCalledWith({ email: "x@y.z", token: "123456", type: "email" });
  });

  it("confirmEmailLinked returns the user once the link was tapped", async () => {
    const { client } = fakeClient(anonUser);
    expect((await confirmEmailLinked(client))?.id).toBe("a1");
  });
});
