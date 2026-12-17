"use client";

import { useEffect, useState } from "react";

import {
  displayedSpeakerPhotoPlan,
  resolveAdminSeminarSpeakerPhotoHref,
} from "@/lib/admin-seminar-speaker-photo-view";
import { resolvePortalSpeakerPhotoHref } from "@/lib/portal-speaker-photo-view";
import { isStorageBackedSpeakerPhoto } from "@/lib/partner-portal-speaker";
import type { PartnerSeminarSpeakerDetail, SeminarSpeaker } from "@/types";

type SpeakerPhotoSource =
  | Pick<
      PartnerSeminarSpeakerDetail,
      | "id"
      | "photoUrl"
      | "photoStorageProvider"
      | "photoStorageBucket"
      | "photoStoragePath"
    >
  | Pick<
      SeminarSpeaker,
      | "id"
      | "portalSpeakerId"
      | "photoUrl"
      | "photoStorageProvider"
      | "photoStorageBucket"
      | "photoStoragePath"
    >;

export function PortalSpeakerPhoto({
  partnerId,
  eventId,
  seminarId,
  speaker,
  alt,
  className,
}: {
  partnerId?: string;
  eventId: string;
  seminarId: string;
  speaker: SpeakerPhotoSource;
  alt: string;
  className?: string;
}) {
  const legacy = speaker.photoUrl?.trim() ?? "";
  const storageBacked = isStorageBackedSpeakerPhoto(speaker);
  const speakerKey =
    "portalSpeakerId" in speaker
      ? speaker.portalSpeakerId
      : "id" in speaker
        ? speaker.id
        : undefined;
  const [src, setSrc] = useState<string | null>(storageBacked ? null : legacy || null);

  useEffect(() => {
    const plan = displayedSpeakerPhotoPlan({ partnerId, speaker });
    if (plan.kind === "legacy") {
      setSrc(plan.url);
      return;
    }
    if (plan.kind === "empty") {
      setSrc(null);
      return;
    }
    let cancelled = false;
    const pending =
      plan.kind === "admin"
        ? resolveAdminSeminarSpeakerPhotoHref({
            eventId,
            seminarId,
            speaker: {
              id: plan.speakerId,
              photoUrl: speaker.photoUrl,
              photoStorageProvider: speaker.photoStorageProvider,
              photoStorageBucket: plan.storageBucket,
              photoStoragePath: plan.storagePath,
            },
          })
        : resolvePortalSpeakerPhotoHref({
            partnerId: plan.partnerId,
            eventId,
            seminarId,
            speaker,
          });
    void pending.then((url) => {
      if (!cancelled) setSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, [
    partnerId,
    eventId,
    seminarId,
    storageBacked,
    legacy,
    speakerKey,
    speaker.photoUrl,
    speaker.photoStorageProvider,
    speaker.photoStorageBucket,
    speaker.photoStoragePath,
  ]);

  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} />
  );
}
