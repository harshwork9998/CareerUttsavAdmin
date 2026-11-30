import { NextResponse } from "next/server";

import { requireSuperuser } from "@/lib/server/admin-auth";
import {
  dismissConsolidatedPartialRegistration,
  parsePartialConsolidationKey,
} from "@/lib/server/partial-registration-service";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

export async function POST(request: Request) {
  const auth = await requireSuperuser();
  if (auth instanceof NextResponse) return auth;

  let body: { consolidationKey?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = parsePartialConsolidationKey(body.consolidationKey ?? "");
  if (!parsed) {
    return NextResponse.json(
      { error: "Invalid partial registration identity" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    await dismissConsolidatedPartialRegistration({
      eventId: parsed.eventId,
      phoneLast10: parsed.phoneLast10,
      dismissedById: auth.user.id,
    });
    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Could not dismiss partial registration" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}