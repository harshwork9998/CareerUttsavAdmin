import {
  decideSeminarClaims,
  occupancyBySeminar,
  SEMINAR_DUPLICATE_TOPIC,
  type SeminarCapacityRef,
} from "@/lib/seminar-allocation";
import { listSpeakerInstitutionOptions } from "@/lib/seminar-speaker-institutions";
import { buildPartnerSeatBlocks } from "@/lib/seminar-partner-seats";
import { releasePartnerBlockSeat } from "@/lib/server/seminar-partner-seat-release";
import type {
  Partner,
  PartnerSeminarSpeakerDetail,
  SeminarSpeaker,
} from "@/types";

export const SPEAKER_INSTITUTION_INELIGIBLE =
  "That institution cannot be assigned to this seminar.";

function clonePartner(partner: Partner): Partner {
  return {
    ...partner,
    seminarSlotAssignments: [...(partner.seminarSlotAssignments ?? [])],
    portalSeminarSpeakers: [...(partner.portalSeminarSpeakers ?? [])],
  };
}

function replacePartner(partners: Partner[], next: Partner): Partner[] {
  return partners.map((partner) => (partner.id === next.id ? next : partner));
}

/** Keep a stored photo when the save omits it. An empty string clears it. */
export function mergeStoredSpeakerPhotoField(
  next: string | undefined,
  prior: string | undefined
): string | undefined {
  if (next === undefined) return prior?.trim() || undefined;
  const trimmed = next.trim();
  return trimmed || undefined;
}

function portalDetail(speaker: SeminarSpeaker): PartnerSeminarSpeakerDetail {
  return {
    id: speaker.portalSpeakerId?.trim() || speaker.id,
    name: speaker.name,
    designation: speaker.designation,
    contact: speaker.contact,
    introduction: speaker.introduction,
    linkedinProfile: speaker.linkedinProfile,
    photoUrl: speaker.photoUrl,
    photoStorageProvider: speaker.photoStorageProvider,
    photoStorageBucket: speaker.photoStorageBucket,
    photoStoragePath: speaker.photoStoragePath,
  };
}

function withPortalSpeaker(
  partner: Partner,
  eventId: string,
  seminarId: string,
  slotIndex: number,
  speaker: SeminarSpeaker,
  now: string
): Partner {
  const rows = [...(partner.portalSeminarSpeakers ?? [])];
  const index = rows.findIndex(
    (row) => row.eventId === eventId && row.seminarId === seminarId
  );
  const current =
    index >= 0
      ? rows[index]!
      : {
          eventId,
          seminarId,
          speakers: [],
          updatedAt: now,
        };
  const speakers = [...current.speakers];
  while (speakers.length <= slotIndex) speakers.push({ name: "" });
  const prior = speakers[slotIndex];
  const detail = portalDetail(speaker);
  const photoStoragePath = mergeStoredSpeakerPhotoField(
    detail.photoStoragePath,
    prior?.photoStoragePath
  );
  const photoStorageBucket = mergeStoredSpeakerPhotoField(
    detail.photoStorageBucket,
    prior?.photoStorageBucket
  );
  speakers[slotIndex] = {
    ...prior,
    ...detail,
    id: prior?.id || detail.id,
    photoUrl: mergeStoredSpeakerPhotoField(detail.photoUrl, prior?.photoUrl),
    photoStorageBucket,
    photoStoragePath,
    photoStorageProvider:
      photoStoragePath && photoStorageBucket
        ? (mergeStoredSpeakerPhotoField(
            detail.photoStorageProvider,
            prior?.photoStorageProvider
          ) as PartnerSeminarSpeakerDetail["photoStorageProvider"])
        : undefined,
  };
  const nextRow = { ...current, speakers, updatedAt: now };
  if (index >= 0) rows[index] = nextRow;
  else rows.push(nextRow);
  return { ...partner, portalSeminarSpeakers: rows, updatedAt: now };
}

function catalogFor(
  partners: readonly Partner[],
  eventId: string,
  seminarId: string,
  panelistSlots: number
): SeminarCapacityRef[] {
  const seminars = new Map<string, SeminarCapacityRef>();
  seminars.set(seminarId, { id: seminarId, eventId, panelistSlots });
  for (const partner of partners) {
    for (const row of partner.seminarSlotAssignments ?? []) {
      if (!row.seminarId || !row.eventId || seminars.has(row.seminarId)) continue;
      seminars.set(row.seminarId, {
        id: row.seminarId,
        eventId: row.eventId,
        panelistSlots: 1,
      });
    }
  }
  return [...seminars.values()];
}

function firstOpenSeat(
  partners: readonly Partner[],
  eventId: string,
  seminarId: string,
  panelistSlots: number,
  preferred: number
): number | null {
  const blocked = new Set(
    buildPartnerSeatBlocks(partners, eventId, seminarId, panelistSlots).map(
      (block) => block.seatIndex
    )
  );
  if (!blocked.has(preferred)) return preferred;
  for (let seat = 0; seat < panelistSlots; seat += 1) {
    if (!blocked.has(seat)) return seat;
  }
  return null;
}

export function applySpeakerInstitutionChoice(input: {
  partners: readonly Partner[];
  eventId: string;
  seminarId: string;
  seminarTitle?: string;
  panelistSlots: number;
  seatIndex: number;
  requestedPartnerId: string;
  previousPartnerId: string;
  organization: string;
  speaker: SeminarSpeaker;
  now: string;
}):
  | {
      ok: true;
      partners: Partner[];
      partnerDrafts?: Map<string, Partner>;
      partnerId?: string;
      organization: string;
      seatIndex: number;
    }
  | { ok: false; status: number; error: string } {
  let partners = input.partners.map(clonePartner);
  const requestedId = input.requestedPartnerId.trim();
  const previousId = input.previousPartnerId.trim();
  const drafts = new Map<string, Partner>();

  if (previousId && previousId !== requestedId) {
    const previous = partners.find((partner) => partner.id === previousId);
    if (previous) {
      const block = buildPartnerSeatBlocks(
        partners,
        input.eventId,
        input.seminarId,
        input.panelistSlots
      ).find(
        (row) => row.partner.id === previousId && row.seatIndex === input.seatIndex
      );
      const released = releasePartnerBlockSeat(
        previous,
        input.eventId,
        input.seminarId,
        block?.speakerSlotIndex ?? 0
      );
      partners = replacePartner(partners, released);
      drafts.set(released.id, released);
    }
  }

  if (!requestedId) {
    const seatIndex = firstOpenSeat(
      partners,
      input.eventId,
      input.seminarId,
      input.panelistSlots,
      input.seatIndex
    );
    if (seatIndex == null) {
      return { ok: false, status: 409, error: "This seminar is full." };
    }
    return {
      ok: true,
      partners,
      partnerDrafts: drafts.size > 0 ? drafts : undefined,
      organization: input.organization.trim(),
      seatIndex,
    };
  }

  const partner = partners.find((row) => row.id === requestedId);
  if (!partner) {
    return { ok: false, status: 400, error: SPEAKER_INSTITUTION_INELIGIBLE };
  }

  const alreadyHeld = (partner.seminarSlotAssignments ?? []).some(
    (row) =>
      row.eventId === input.eventId &&
      row.seminarId === input.seminarId &&
      row.slots > 0
  );

  let slotIndex = 0;
  if (requestedId === previousId && alreadyHeld) {
    const block = buildPartnerSeatBlocks(
      partners,
      input.eventId,
      input.seminarId,
      input.panelistSlots
    ).find((row) => row.partner.id === requestedId && row.seatIndex === input.seatIndex);
    slotIndex = block?.speakerSlotIndex ?? 0;
  } else if (alreadyHeld) {
    return { ok: false, status: 400, error: SEMINAR_DUPLICATE_TOPIC };
  } else {
    const eligible = listSpeakerInstitutionOptions({
      partners,
      eventId: input.eventId,
      seminarId: input.seminarId,
      panelistSlots: input.panelistSlots,
    });
    if (!eligible.some((option) => option.partnerId === requestedId)) {
      return { ok: false, status: 400, error: SPEAKER_INSTITUTION_INELIGIBLE };
    }
    const nextAssignments = [
      ...(partner.seminarSlotAssignments ?? []),
      {
        eventId: input.eventId,
        seminarId: input.seminarId,
        slots: 1,
        seminarTitle: input.seminarTitle?.trim() || undefined,
        confirmedAt: input.now,
      },
    ];
    const decision = decideSeminarClaims({
      existingAssignments: partner.seminarSlotAssignments ?? [],
      nextAssignments,
      previousPartnerships: (partner.eventPartnerships ?? []).map((row) => ({
        eventId: row.eventId,
        seminarSlotCount: row.seminarSlotCount ?? 0,
      })),
      nextPartnerships: (partner.eventPartnerships ?? []).map((row) => ({
        eventId: row.eventId,
        seminarSlotCount: row.seminarSlotCount ?? 0,
      })),
      seminars: catalogFor(partners, input.eventId, input.seminarId, input.panelistSlots),
      otherOccupancy: occupancyBySeminar(partners, partner.id),
    });
    if (!decision.ok) {
      return { ok: false, status: decision.status, error: decision.error };
    }
    partners = replacePartner(partners, {
      ...partner,
      seminarSlotAssignments: nextAssignments,
      updatedAt: input.now,
    });
    slotIndex = 0;
  }

  const linked = partners.find((row) => row.id === requestedId)!;
  const synced = withPortalSpeaker(
    linked,
    input.eventId,
    input.seminarId,
    slotIndex,
    input.speaker,
    input.now
  );
  partners = replacePartner(partners, synced);
  drafts.set(synced.id, synced);

  const block = buildPartnerSeatBlocks(
    partners,
    input.eventId,
    input.seminarId,
    input.panelistSlots
  ).find((row) => row.partner.id === requestedId && row.speakerSlotIndex === slotIndex);

  return {
    ok: true,
    partners,
    partnerDrafts: drafts,
    partnerId: requestedId,
    organization: synced.name,
    seatIndex: block?.seatIndex ?? input.seatIndex,
  };
}
