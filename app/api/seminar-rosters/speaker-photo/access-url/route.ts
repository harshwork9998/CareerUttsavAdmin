import { NextResponse } from "next/server";

import { resolveAdminSeminarSpeakerPhotoAccessUrl } from "@/lib/server/admin-seminar-speaker-photo";
import { requireAdminUser } from "@/lib/server/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const url = new URL(request.url);
  const eventId = url.searchParams.get("eventId")?.trim() ?? "";
  const seminarId = url.searchParams.get("seminarId")?.trim() ?? "";
  const speakerId = url.searchParams.get("speakerId")?.trim() ?? "";
  const storageBucket = url.searchParams.get("storageBucket")?.trim() ?? "";
  const storagePath = url.searchParams.get("storagePath")?.trim() ?? "";
  if (!eventId || !seminarId || !speakerId || !storageBucket || !storagePath) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const result = await resolveAdminSeminarSpeakerPhotoAccessUrl({
    eventId,
    seminarId,
    speakerId,
    storageBucket,
    storagePath,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ url: result.url });
}