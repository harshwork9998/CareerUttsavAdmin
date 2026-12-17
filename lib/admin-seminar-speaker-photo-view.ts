import { isStorageBackedSpeakerPhoto } from "@/lib/partner-portal-speaker";
import type { SeminarSpeaker } from "@/types";

export type DisplayedSpeakerPhotoPlan =
  | { kind: "empty" }
  | { kind: "legacy"; url: string }
  | { kind: "partner"; partnerId: string; speakerId: string }
  | { kind: "admin"; speakerId: string; storageBucket: string; storagePath: string };

/** Choose how a stage or roster photo should be opened. Moderators have no partner id. */
export function displayedSpeakerPhotoPlan(input: {
  partnerId?: string;
  speaker: {
    id?: string;
    portalSpeakerId?: string;
    photoUrl?: string;
    photoStorageProvider?: "supabase";
    photoStorageBucket?: string;
    photoStoragePath?: string;
  };
}): DisplayedSpeakerPhotoPlan {
  const partnerId = input.partnerId?.trim() ?? "";
  const rosterId = input.speaker.id?.trim() || input.speaker.portalSpeakerId?.trim() || "";
  const storagePath = input.speaker.photoStoragePath?.trim() ?? "";
  const storageBucket = input.speaker.photoStorageBucket?.trim() ?? "";
  if (isStorageBackedSpeakerPhoto(input.speaker) && partnerId) {
    const speakerId = input.speaker.portalSpeakerId?.trim() || input.speaker.id?.trim() || "";
    return speakerId ? { kind: "partner", partnerId, speakerId } : { kind: "empty" };
  }
  if (
    isStorageBackedSpeakerPhoto(input.speaker) &&
    storagePath.startsWith("seminar-speakers/") &&
    rosterId &&
    storageBucket
  ) {
    return {
      kind: "admin",
      speakerId: rosterId,
      storageBucket,
      storagePath,
    };
  }
  const legacy = input.speaker.photoUrl?.trim() ?? "";
  return legacy ? { kind: "legacy", url: legacy } : { kind: "empty" };
}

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