import { isStorageBackedSpeakerPhoto } from "@/lib/partner-portal-speaker";
import type { SeminarSpeaker } from "@/types";

export async function resolveAdminSeminarSpeakerPhotoHref(input: {
  eventId: string;
  seminarId: string;
  speaker: Pick<
    SeminarSpeaker,
  | "id"
  | "photoUrl"
  | "photoStorageProvider"
  | "photoStorageBucket"
  | "photoStoragePath"
  >;
}): Promise<string | null> {
  const legacy = input.speaker.photoUrl?.trim() ?? "";
  if (!isStorageBackedSpeakerPhoto(input.speaker)) {
    return legacy || null;
  }
  const params = new URLSearchParams({
    eventId: input.eventId,
    seminarId: input.seminarId,
    speakerId: input.speaker.id,
    storageBucket: input.speaker.photoStorageBucket ?? "",
    storagePath: input.speaker.photoStoragePath ?? "",
  });
  const res = await fetch(
    `/api/seminar-rosters/speaker-photo/access-url?${params}`,
    { cache: "no-store" }
  );
  if (!res.ok) return legacy || null;
  const payload = (await res.json().catch(() => null)) as { url?: string } | null;
  return typeof payload?.url === "string" ? payload.url : legacy || null;
}