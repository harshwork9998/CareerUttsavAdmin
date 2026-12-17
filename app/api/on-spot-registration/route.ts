import { NextResponse } from "next/server";

import { canRegisterOnSpot } from "@/lib/access-control";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { getAuthenticatedAdminUser } from "@/lib/server/admin-auth";
import {
  onSpotContext,
  registerOnSpotStudent,
} from "@/lib/server/on-spot-registration";

export const dynamic = "force-dynamic";

async function requireOnSpotUser() {
  const user = await getAuthenticatedAdminUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canRegisterOnSpot(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return user;
}

export async function GET(request: Request) {
  const auth = await requireOnSpotUser();
  if (auth instanceof NextResponse) return auth;
  const eventId = new URL(request.url).searchParams.get("eventId")?.trim() || undefined;
  const context = await onSpotContext(eventId || CURRENT_EVENT_ID);
  return NextResponse.json(context, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const auth = await requireOnSpotUser();
  if (auth instanceof NextResponse) return auth;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  const result = await registerOnSpotStudent({
    eventId: typeof body.eventId === "string" ? body.eventId : undefined,
    operationId: typeof body.operationId === "string" ? body.operationId : undefined,
    studentName: typeof body.studentName === "string" ? body.studentName : undefined,
    email: typeof body.email === "string" ? body.email : undefined,
    phone: typeof body.phone === "string" ? body.phone : undefined,
    college: typeof body.college === "string" ? body.college : undefined,
    classLabel: typeof body.classLabel === "string" ? body.classLabel : undefined,
    interestedStream: typeof body.interestedStream === "string" ? body.interestedStream : undefined,
    board: typeof body.board === "string" ? body.board : undefined,
    gender: typeof body.gender === "string" ? body.gender : undefined,
    city: typeof body.city === "string" ? body.city : undefined,
    parentPhone: typeof body.parentPhone === "string" ? body.parentPhone : undefined,
    seminarIds: Array.isArray(body.seminarIds)
      ? body.seminarIds.filter((id): id is string => typeof id === "string")
      : [],
    selectedDate: typeof body.selectedDate === "string" ? body.selectedDate : undefined,
    sendConfirmationEmail: body.sendConfirmationEmail === true,
    operatorId: auth.id,
  });
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({
    replay: result.replay,
    registration: result.registration,
  });
}
