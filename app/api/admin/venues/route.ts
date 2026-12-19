import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

// GET ?q=: search FYN's own venues by name, for re-linking an event in admin.
// /api/admin/* is behind the admin cookie (middleware.ts).
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return NextResponse.json({ venues: [] });

  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const { data, error } = await supabaseAdmin
    .from("venues")
    .select("id, name, address, neighborhood, venue_category")
    .ilike("name", pattern)
    .order("name")
    .limit(12);

  if (error) {
    console.error("Admin venue search error:", error);
    return NextResponse.json({ error: "Venue search failed" }, { status: 500 });
  }
  return NextResponse.json({ venues: data ?? [] });
}
