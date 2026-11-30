import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import {
  parsePartialConsolidationKey,
  upsertPartialRegistrationRemarks,
} from "@/lib/server/partial-registration-service";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

export async function PATCH(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  let body: { consolidationKey?: string; remarks?: string } = {};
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

  const remarks = typeof body.remarks === "string" ? body.remarks : "";
  if (remarks.length > 2000) {
    return NextResponse.json(
      { error: "Remarks are too long" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    await upsertPartialRegistrationRemarks({
      eventId: parsed.eventId,
      phoneLast10: parsed.phoneLast10,
      remarks,
      updatedById: auth.user.id,
    });
    return NextResponse.json({ ok: true, remarks }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Could not save remarks" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}