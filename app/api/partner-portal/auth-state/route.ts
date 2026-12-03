import { NextResponse } from "next/server";

import { requirePartnerPortalServiceAuth } from "@/lib/server/partner-portal-service-auth";
import { getPartnerPortalAuthStateForApi } from "@/lib/server/partner-portal-auth-state";
import { logPortalPerf } from "@/lib/server/portal-perf-log";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const startedAt = performance.now();
  const unauthorized = requirePartnerPortalServiceAuth(request);
  if (unauthorized) return unauthorized;

  let body: { partnerId?: string } = {};
  try {
    body = (await request.json()) as { partnerId?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const partnerId = body.partnerId?.trim() ?? "";
  if (!partnerId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const state = await getPartnerPortalAuthStateForApi(partnerId);
  if (!state) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  logPortalPerf("auth-state", startedAt);
  return NextResponse.json({
    ok: true,
    ...state,
  });
}
