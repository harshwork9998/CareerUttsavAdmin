import { NextResponse } from "next/server";

import { requireRegistrationCheckInUser } from "@/lib/server/admin-auth";
import { listEventsForApi } from "@/lib/server/event-service";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

/** Event id and title only, for the gate scanner picker. */
export async function GET() {
  const auth = await requireRegistrationCheckInUser();
  if (auth instanceof NextResponse) return auth;

  const events = await listEventsForApi();
  return NextResponse.json(
    {
      events: events.map((event) => ({ id: event.id, title: event.title })),
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
