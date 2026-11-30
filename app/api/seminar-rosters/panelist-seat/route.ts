import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import {
  removeSeminarPanelistSeat,
  saveSeminarPanelistSeat,
} from "@/lib/server/seminar-panelist-seat-service";
import type { SeminarSpeaker } from "@/types";

export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  let body: {
    eventId?: string;
    seminarId?: string;
    seatIndex?: number;
    speaker?: SeminarSpeaker;
    ifMatchUpdatedAt?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.eventId || !body.seminarId || typeof body.seatIndex !== "number") {
    return NextResponse.json({ error: "Invalid panelist seat payload" }, { status: 400 });
  }
  if (!body.speaker) {
    return NextResponse.json({ error: "Speaker details are required" }, { status: 400 });
  }

  const result = await saveSeminarPanelistSeat({
    eventId: body.eventId,
    seminarId: body.seminarId,
    seatIndex: body.seatIndex,
    speaker: body.speaker,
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
    seatIndex?: number;
    ifMatchUpdatedAt?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.eventId || !body.seminarId || typeof body.seatIndex !== "number") {
    return NextResponse.json({ error: "Invalid panelist seat payload" }, { status: 400 });
  }

  const result = await removeSeminarPanelistSeat({
    eventId: body.eventId,
    seminarId: body.seminarId,
    seatIndex: body.seatIndex,
    ifMatchUpdatedAt: body.ifMatchUpdatedAt,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.roster);
}