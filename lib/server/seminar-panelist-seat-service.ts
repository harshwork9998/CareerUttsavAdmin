import {
  buildPartnerSeatBlocks,
  blockedPartnerForSeat,
  panelistSeatsFromRoster,
  rosterFromPanelistSeats,
} from "@/lib/seminar-partner-seats";
import {
  computeSeminarSeatOccupancy,
  isPanelistSeatOccupied,
} from "@/lib/seminar-seat-occupancy";
import { validateAdminSeminarSpeakerForSave } from "@/lib/seminar-admin-speaker-validation";
import {
  getSeminarRosterForApi,
  upsertSeminarRosterForApi,
  validateSeminarSessionForRoster,
} from "@/lib/server/seminar-roster-service";
import { listPartnersForApi, updatePartnerForApi } from "@/lib/server/partner-service";
import { releasePartnerBlockSeat } from "@/lib/server/seminar-partner-seat-release";
import { applySpeakerInstitutionChoice } from "@/lib/server/seminar-speaker-claim";
import {
  runSeminarSessionTransaction,
  SeminarSessionWriteConflict,
  supportsSeminarSessionTransactions,
  type SeminarSessionTxContext,
} from "@/lib/server/seminar-session-transaction";
import type { SeminarRosterWriteResult } from "@/lib/server/seminar-roster-service";
import type { Partner, SeminarSpeaker, SeminarSessionRoster } from "@/types";

export const SEMINAR_SEAT_STALE_ROSTER =
  "This seminar roster was updated elsewhere. Refresh and try again.";
export const SEMINAR_SEAT_CAPACITY_FULL = "This seminar has no available panelist seats.";
export const SEMINAR_SEAT_INVALID = "That panelist seat could not be updated.";
export const SEMINAR_SEAT_CONFLICT = "That seat is no longer available.";

function emptyRoster(eventId: string, seminarId: string): SeminarSessionRoster {
  return {
    eventId,
    seminarId,
    moderator: null,
    panelists: [],
    topicBrief: "",
    notes: "",
    updatedAt: new Date().toISOString(),
  };
}

function writeConflict(error: unknown): SeminarRosterWriteResult {
  if (error instanceof SeminarSessionWriteConflict) {
    return { ok: false, status: error.status, error: error.message };
  }
  throw error;
}

function baseRosterFields(
  existing: SeminarSessionRoster | null,
  eventId: string,
  seminarId: string
): SeminarSessionRoster {
  const base = existing ?? emptyRoster(eventId, seminarId);
  return {
    ...base,
    eventId,
    seminarId,
    moderator: existing?.moderator ?? null,
    topicBrief: existing?.topicBrief ?? "",
    notes: existing?.notes ?? "",
  };
}

export type PanelistSeatSavePlan = {
  nextRoster: SeminarSessionRoster;
  partnerDrafts?: Map<string, Partner>;
};

/** @internal Exported for transactional plan unit tests. */
export function planPanelistSeatSave(
  ctx: SeminarSessionTxContext,
  input: {
    eventId: string;
    seminarId: string;
    seatIndex: number;
    speaker: SeminarSpeaker;
    seminarTitle?: string;
    now?: string;
  }
): PanelistSeatSavePlan {
  const panelistSlots = ctx.panelistSlots;
  if (panelistSlots == null || panelistSlots < 1) {
    throw new SeminarSessionWriteConflict(409, SEMINAR_SEAT_CAPACITY_FULL);
  }
  if (input.seatIndex < 0 || input.seatIndex >= panelistSlots) {
    throw new SeminarSessionWriteConflict(400, SEMINAR_SEAT_INVALID);
  }

  const blocks = buildPartnerSeatBlocks(
    ctx.partners,
    input.eventId,
    input.seminarId,
    panelistSlots
  );
  const block = blockedPartnerForSeat(blocks, input.seatIndex);
  const persistedOnly = baseRosterFields(
    ctx.existingRoster,
    input.eventId,
    input.seminarId
  );
  const persistedSeats = panelistSeatsFromRoster(persistedOnly, panelistSlots);
  const persistedSpeaker = persistedSeats[input.seatIndex] ?? null;
  const previous =
    ctx.existingRoster?.panelists.find(
      (p) => (p.seatIndex ?? -1) === input.seatIndex
    ) ?? null;
  const previousPartnerId = block?.partner.id ?? previous?.partnerId?.trim() ?? "";
  const requestedPartnerId =
    input.speaker.partnerId === undefined
      ? previousPartnerId
      : input.speaker.partnerId.trim();
  const requestedPartner = requestedPartnerId
    ? ctx.partners.find((partner) => partner.id === requestedPartnerId)
    : undefined;
  const partnerLinked = Boolean(requestedPartnerId);
  const organization = requestedPartner
    ? requestedPartner.name
    : requestedPartnerId
      ? input.speaker.organization
      : input.speaker.organization;

  const validated = validateAdminSeminarSpeakerForSave({
    speaker: {
      ...input.speaker,
      seatIndex: input.seatIndex,
      partnerId: requestedPartnerId || undefined,
      organization,
    },
    previous,
    partnerLinked,
  });
  if (!validated.ok) {
    throw new SeminarSessionWriteConflict(400, validated.error);
  }

  const sameSeatOccupied = isPanelistSeatOccupied({
    seatIndex: input.seatIndex,
    blocks: [],
    speaker: persistedSpeaker,
  });
  const editingSame =
    Boolean(previous?.id) && previous?.id === validated.speaker.id;
  if (
    sameSeatOccupied &&
    !editingSame &&
    persistedSpeaker?.id !== validated.speaker.id
  ) {
    throw new SeminarSessionWriteConflict(409, SEMINAR_SEAT_CONFLICT);
  }

  if (!sameSeatOccupied && !requestedPartnerId) {
    const occupancy = computeSeminarSeatOccupancy({
      eventId: input.eventId,
      seminarId: input.seminarId,
      panelistSlots,
      roster: ctx.existingRoster,
      partners: ctx.partners,
    });
    if ((occupancy.available ?? 0) <= 0) {
      throw new SeminarSessionWriteConflict(409, SEMINAR_SEAT_CAPACITY_FULL);
    }
  }

  const linked = applySpeakerInstitutionChoice({
    partners: ctx.partners,
    eventId: input.eventId,
    seminarId: input.seminarId,
    seminarTitle: input.seminarTitle,
    panelistSlots,
    seatIndex: input.seatIndex,
    requestedPartnerId,
    previousPartnerId,
    organization: validated.speaker.organization,
    speaker: validated.speaker,
    now: input.now ?? new Date().toISOString(),
  });
  if (!linked.ok) {
    throw new SeminarSessionWriteConflict(linked.status, linked.error);
  }

  const seats = [...persistedSeats];
  const speakerId =
    validated.speaker.id || previous?.id || `spk-${linked.seatIndex}-${Date.now()}`;
  if (
    linked.seatIndex !== input.seatIndex &&
    seats[linked.seatIndex]?.id &&
    seats[linked.seatIndex]?.id !== speakerId
  ) {
    throw new SeminarSessionWriteConflict(409, SEMINAR_SEAT_CONFLICT);
  }
  if (linked.seatIndex !== input.seatIndex && seats[input.seatIndex]?.id === speakerId) {
    seats[input.seatIndex] = null;
  }
  seats[linked.seatIndex] = {
    ...validated.speaker,
    id: speakerId,
    seatIndex: linked.seatIndex,
    partnerId: linked.partnerId,
    organization: linked.organization,
    portalSpeakerId: linked.partnerId ? validated.speaker.portalSpeakerId : undefined,
  };

  return {
    nextRoster: rosterFromPanelistSeats(persistedOnly, seats),
    partnerDrafts: linked.partnerDrafts,
  };
}

/** @internal Exported for transactional plan unit tests. */
export function planPanelistSeatRemove(
  ctx: SeminarSessionTxContext,
  input: { eventId: string; seminarId: string; seatIndex: number }
): { nextRoster: SeminarSessionRoster; partnerDrafts?: Map<string, Partner> } {
  const panelistSlots = ctx.panelistSlots ?? 0;
  if (input.seatIndex < 0 || input.seatIndex >= panelistSlots) {
    throw new SeminarSessionWriteConflict(400, SEMINAR_SEAT_INVALID);
  }

  const blocks = buildPartnerSeatBlocks(
    ctx.partners,
    input.eventId,
    input.seminarId,
    panelistSlots
  );
  const block = blockedPartnerForSeat(blocks, input.seatIndex);

  const partnerDrafts = new Map<string, Partner>();
  if (block) {
    const partner = ctx.partners.find((row) => row.id === block.partner.id);
    if (partner) {
      partnerDrafts.set(
        partner.id,
        releasePartnerBlockSeat(
          partner,
          input.eventId,
          input.seminarId,
          block.speakerSlotIndex
        )
      );
    }
  }

  const persistedOnly = baseRosterFields(
    ctx.existingRoster,
    input.eventId,
    input.seminarId
  );
  const seats = panelistSeatsFromRoster(persistedOnly, panelistSlots);
  seats[input.seatIndex] = null;
  return {
    nextRoster: rosterFromPanelistSeats(persistedOnly, seats),
    partnerDrafts: partnerDrafts.size > 0 ? partnerDrafts : undefined,
  };
}

async function persistRosterWrite(input: {
  eventId: string;
  seminarId: string;
  ifMatchUpdatedAt?: string | null;
  nextRoster: SeminarSessionRoster;
  partnerDrafts?: Map<string, Partner>;
}): Promise<SeminarRosterWriteResult> {
  if (supportsSeminarSessionTransactions()) {
    try {
      const { roster } = await runSeminarSessionTransaction(
        {
          eventId: input.eventId,
          seminarId: input.seminarId,
          ifMatchUpdatedAt: input.ifMatchUpdatedAt,
        },
        async () => ({
          value: true,
          nextRoster: input.nextRoster,
          partnerDrafts: input.partnerDrafts,
        })
      );
      return { ok: true, roster };
    } catch (error) {
      return writeConflict(error);
    }
  }
  return upsertSeminarRosterForApi(input.nextRoster, {
    ifMatchUpdatedAt: input.ifMatchUpdatedAt,
  });
}

export async function saveSeminarPanelistSeat(input: {
  eventId: string;
  seminarId: string;
  seatIndex: number;
  speaker: SeminarSpeaker;
  ifMatchUpdatedAt?: string | null;
}): Promise<SeminarRosterWriteResult> {
  const validation = await validateSeminarSessionForRoster(
    input.eventId,
    input.seminarId
  );
  if (!validation.ok) return validation;
  const panelistSlots = validation.panelistSlots;
  if (panelistSlots == null || panelistSlots < 1) {
    return { ok: false, status: 409, error: SEMINAR_SEAT_CAPACITY_FULL };
  }
  if (
    !Number.isInteger(input.seatIndex) ||
    input.seatIndex < 0 ||
    input.seatIndex >= panelistSlots
  ) {
    return { ok: false, status: 400, error: SEMINAR_SEAT_INVALID };
  }

  if (supportsSeminarSessionTransactions()) {
    try {
      const { roster } = await runSeminarSessionTransaction(
        {
          eventId: input.eventId,
          seminarId: input.seminarId,
          ifMatchUpdatedAt: input.ifMatchUpdatedAt,
        },
        async (ctx) => {
          const planned = planPanelistSeatSave(ctx, input);
          return {
            value: true,
            nextRoster: planned.nextRoster,
            partnerDrafts: planned.partnerDrafts,
          };
        }
      );
      return { ok: true, roster };
    } catch (error) {
      return writeConflict(error);
    }
  }

  const partners = await listPartnersForApi();
  const existingRoster = await getSeminarRosterForApi(input.eventId, input.seminarId);
  let planned: PanelistSeatSavePlan;
  try {
    planned = planPanelistSeatSave(
      { panelistSlots, existingRoster, partners },
      input
    );
  } catch (error) {
    return writeConflict(error);
  }

  if (planned.partnerDrafts) {
    for (const partner of planned.partnerDrafts.values()) {
      const saved = await updatePartnerForApi(partner.id, {
        seminarSlotAssignments: partner.seminarSlotAssignments,
        portalSeminarSpeakers: partner.portalSeminarSpeakers,
      });
      if (!saved.ok) return saved;
    }
  }

  return persistRosterWrite({
    eventId: input.eventId,
    seminarId: input.seminarId,
    ifMatchUpdatedAt: input.ifMatchUpdatedAt,
    nextRoster: planned.nextRoster,
  });
}

export async function removeSeminarPanelistSeat(input: {
  eventId: string;
  seminarId: string;
  seatIndex: number;
  ifMatchUpdatedAt?: string | null;
}): Promise<SeminarRosterWriteResult> {
  const validation = await validateSeminarSessionForRoster(
    input.eventId,
    input.seminarId
  );
  if (!validation.ok) return validation;
  const panelistSlots = validation.panelistSlots ?? 0;
  if (
    !Number.isInteger(input.seatIndex) ||
    input.seatIndex < 0 ||
    input.seatIndex >= panelistSlots
  ) {
    return { ok: false, status: 400, error: SEMINAR_SEAT_INVALID };
  }

  if (supportsSeminarSessionTransactions()) {
    try {
      const { roster } = await runSeminarSessionTransaction(
        {
          eventId: input.eventId,
          seminarId: input.seminarId,
          ifMatchUpdatedAt: input.ifMatchUpdatedAt,
        },
        async (ctx) => {
          const planned = planPanelistSeatRemove(ctx, input);
          return {
            value: true,
            nextRoster: planned.nextRoster,
            partnerDrafts: planned.partnerDrafts,
          };
        }
      );
      return { ok: true, roster };
    } catch (error) {
      return writeConflict(error);
    }
  }

  const partners = await listPartnersForApi();
  const existingRoster = await getSeminarRosterForApi(
    input.eventId,
    input.seminarId
  );

  const blocks = buildPartnerSeatBlocks(
    partners,
    input.eventId,
    input.seminarId,
    panelistSlots
  );
  const block = blockedPartnerForSeat(blocks, input.seatIndex);

  const partnerDrafts = new Map<string, Partner>();
  if (block) {
    const partner = partners.find((row) => row.id === block.partner.id);
    if (partner) {
      partnerDrafts.set(
        partner.id,
        releasePartnerBlockSeat(
          partner,
          input.eventId,
          input.seminarId,
          block.speakerSlotIndex
        )
      );
    }
  }

  const persistedOnly = baseRosterFields(
    existingRoster,
    input.eventId,
    input.seminarId
  );
  const seats = panelistSeatsFromRoster(persistedOnly, panelistSlots);
  seats[input.seatIndex] = null;
  const nextRoster = rosterFromPanelistSeats(persistedOnly, seats);

  return persistRosterWrite({
    eventId: input.eventId,
    seminarId: input.seminarId,
    ifMatchUpdatedAt: input.ifMatchUpdatedAt,
    nextRoster,
    partnerDrafts: partnerDrafts.size > 0 ? partnerDrafts : undefined,
  });
}

export function planModeratorSave(input: {
  existingRoster: SeminarSessionRoster | null;
  eventId: string;
  seminarId: string;
  moderator: SeminarSpeaker | null;
}):
  | { ok: true; nextRoster: SeminarSessionRoster }
  | { ok: false; status: 400; error: string } {
  const base = baseRosterFields(input.existingRoster, input.eventId, input.seminarId);
  const panelists = input.existingRoster?.panelists ?? [];
  if (!input.moderator) {
    return {
      ok: true,
      nextRoster: { ...base, moderator: null, panelists },
    };
  }
  const validated = validateAdminSeminarSpeakerForSave({
    speaker: input.moderator,
    previous: input.existingRoster?.moderator,
    partnerLinked: false,
  });
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }
  return {
    ok: true,
    nextRoster: { ...base, moderator: validated.speaker, panelists },
  };
}

export async function saveSeminarModerator(input: {
  eventId: string;
  seminarId: string;
  moderator: SeminarSpeaker | null;
  ifMatchUpdatedAt?: string | null;
}): Promise<SeminarRosterWriteResult> {
  const validation = await validateSeminarSessionForRoster(
    input.eventId,
    input.seminarId
  );
  if (!validation.ok) return validation;

  const existingRoster = await getSeminarRosterForApi(
    input.eventId,
    input.seminarId
  );
  const planned = planModeratorSave({
    existingRoster,
    eventId: input.eventId,
    seminarId: input.seminarId,
    moderator: input.moderator,
  });
  if (!planned.ok) return planned;

  return persistRosterWrite({
    eventId: input.eventId,
    seminarId: input.seminarId,
    ifMatchUpdatedAt: input.ifMatchUpdatedAt,
    nextRoster: planned.nextRoster,
  });
}

export async function removeSeminarModerator(input: {
  eventId: string;
  seminarId: string;
  ifMatchUpdatedAt?: string | null;
}): Promise<SeminarRosterWriteResult> {
  return saveSeminarModerator({
    ...input,
    moderator: null,
  });
}