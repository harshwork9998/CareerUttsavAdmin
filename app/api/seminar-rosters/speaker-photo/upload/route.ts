import { NextResponse } from "next/server";

import { uploadAdminSeminarSpeakerPhoto } from "@/lib/server/admin-seminar-speaker-photo";
import { requireAdminUser } from "@/lib/server/admin-auth";

export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const form = await request.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
  }

  const eventId = String(form.get("eventId") ?? "").trim();
  const seminarId = String(form.get("seminarId") ?? "").trim();
  const speakerId = String(form.get("speakerId") ?? "").trim() || undefined;
  const file = form.get("file");
  if (!eventId || !seminarId || !(file instanceof File)) {
    return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File is too large." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const result = await uploadAdminSeminarSpeakerPhoto({
    eventId,
    seminarId,
    speakerId,
    fileName: file.name,
    mimeType: file.type,
    fileSizeBytes: file.size,
    body: buffer,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({
    speakerId: result.speakerId,
    photoStorageProvider: "supabase",
    photoStorageBucket: result.storageBucket,
    photoStoragePath: result.storagePath,
    photoFileName: result.fileName,
    photoMimeType: result.mimeType,
    photoFileSizeBytes: result.fileSizeBytes,
    photoUrl: "",
  });
}