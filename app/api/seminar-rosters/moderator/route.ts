import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import {
  removeSeminarModerator,
  saveSeminarModerator,
} from "@/lib/server/seminar-panelist-seat-service";
import type { SeminarSpeaker } from "@/types";

export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  let body: {
    eventId?: string;
    seminarId?: string;
    moderator?: SeminarSpeaker | null;
    ifMatchUpdatedAt?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.eventId || !body.seminarId) {
    return NextResponse.json({ error: "Invalid moderator payload" }, { status: 400 });
  }

  const result = await saveSeminarModerator({
    eventId: body.eventId,
    seminarId: body.seminarId,
    moderator: body.moderator ?? null,
    ifMatchUpdatedAt: body.ifMatchUpdatedAt,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.roster);
}

export async function DELETE(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  let body: {
    eventId?: string;
    seminarId?: string;
    ifMatchUpdatedAt?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.eventId || !body.seminarId) {
    return NextResponse.json({ error: "Invalid moderator payload" }, { status: 400 });
  }

  const result = await removeSeminarModerator({
    eventId: body.eventId,
    seminarId: body.seminarId,
    ifMatchUpdatedAt: body.ifMatchUpdatedAt,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.roster);
}