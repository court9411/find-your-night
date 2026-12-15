import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCheckinContext } from "@/lib/checkinContext";

/** GET ?venueId= — what the check-in sheet needs: my report tonight, cooldown, points, prefill. */
export async function GET(request: Request) {
  const venueId = new URL(request.url).searchParams.get("venueId");
  if (!venueId) return NextResponse.json({ error: "venueId is required" }, { status: 400 });

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  try {
    return NextResponse.json(await getCheckinContext(venueId, user?.id ?? null));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Lookup failed" }, { status: 500 });
  }
}
