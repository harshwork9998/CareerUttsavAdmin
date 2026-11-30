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
import { listPartnersForApi } from "@/lib/server/partner-service";
import { releasePartnerBlockSeat } from "@/lib/server/seminar-partner-seat-release";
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

/** @internal Exported for transactional plan unit tests. */
export function planPanelistSeatSave(
  ctx: SeminarSessionTxContext,
  input: {
    eventId: string;
    seminarId: string;
    seatIndex: number;
    speaker: SeminarSpeaker;
  }
): SeminarSessionRoster {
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
  const partnerLinked = Boolean(block);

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

  const validated = validateAdminSeminarSpeakerForSave({
    speaker: {
      ...input.speaker,
      seatIndex: input.seatIndex,
      partnerId: partnerLinked ? block!.partner.id : input.speaker.partnerId,
      organization: partnerLinked
        ? block!.partner.name
        : input.speaker.organization,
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

  const seats = [...persistedSeats];
  seats[input.seatIndex] = {
    ...validated.speaker,
    id:
      validated.speaker.id ||
      previous?.id ||
      `spk-${input.seatIndex}-${Date.now()}`,
    seatIndex: input.seatIndex,
    partnerId: partnerLinked ? block!.partner.id : validated.speaker.partnerId,
    organization: partnerLinked
      ? block!.partner.name
      : validated.speaker.organization,
  };

  return rosterFromPanelistSeats(persistedOnly, seats);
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
        async (ctx) => ({
          value: true,
          nextRoster: planPanelistSeatSave(ctx, input),
        })
      );
      return { ok: true, roster };
    } catch (error) {
      return writeConflict(error);
    }
  }

  const partners = await listPartnersForApi();
  const existingRoster = await getSeminarRosterForApi(input.eventId, input.seminarId);

  const blocks = buildPartnerSeatBlocks(
    partners,
    input.eventId,
    input.seminarId,
    panelistSlots
  );
  const block = blockedPartnerForSeat(blocks, input.seatIndex);
  const partnerLinked = Boolean(block);

  const persistedOnly = baseRosterFields(
    existingRoster,
    input.eventId,
    input.seminarId
  );
  const persistedSeats = panelistSeatsFromRoster(persistedOnly, panelistSlots);
  const persistedSpeaker = persistedSeats[input.seatIndex] ?? null;
  const previous =
    existingRoster?.panelists.find(
      (p) => (p.seatIndex ?? -1) === input.seatIndex
    ) ?? null;

  const validated = validateAdminSeminarSpeakerForSave({
    speaker: {
      ...input.speaker,
      seatIndex: input.seatIndex,
      partnerId: partnerLinked ? block!.partner.id : input.speaker.partnerId,
      organization: partnerLinked
        ? block!.partner.name
        : input.speaker.organization,
    },
    previous,
    partnerLinked,
  });
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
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
    return { ok: false, status: 409, error: SEMINAR_SEAT_CONFLICT };
  }

  if (!sameSeatOccupied) {
    const occupancy = computeSeminarSeatOccupancy({
      eventId: input.eventId,
      seminarId: input.seminarId,
      panelistSlots,
      roster: existingRoster,
      partners,
    });
    if ((occupancy.available ?? 0) <= 0) {
      return { ok: false, status: 409, error: SEMINAR_SEAT_CAPACITY_FULL };
    }
  }

  const seats = [...persistedSeats];
  seats[input.seatIndex] = {
    ...validated.speaker,
    id:
      validated.speaker.id ||
      previous?.id ||
      `spk-${input.seatIndex}-${Date.now()}`,
    seatIndex: input.seatIndex,
    partnerId: partnerLinked ? block!.partner.id : validated.speaker.partnerId,
    organization: partnerLinked
      ? block!.partner.name
      : validated.speaker.organization,
  };

  const nextRoster = rosterFromPanelistSeats(persistedOnly, seats);

  return persistRosterWrite({
    eventId: input.eventId,
    seminarId: input.seminarId,
    ifMatchUpdatedAt: input.ifMatchUpdatedAt,
    nextRoster,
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
  const base = baseRosterFields(existingRoster, input.eventId, input.seminarId);

  if (input.moderator) {
    const validated = validateAdminSeminarSpeakerForSave({
      speaker: input.moderator,
      previous: existingRoster?.moderator,
      partnerLinked: false,
    });
    if (!validated.ok) {
      return { ok: false, status: 400, error: validated.error };
    }
    const nextRoster: SeminarSessionRoster = {
      ...base,
      moderator: validated.speaker,
      panelists: existingRoster?.panelists ?? [],
    };
    return persistRosterWrite({
      eventId: input.eventId,
      seminarId: input.seminarId,
      ifMatchUpdatedAt: input.ifMatchUpdatedAt,
      nextRoster,
    });
  }

  const nextRoster: SeminarSessionRoster = {
    ...base,
    moderator: null,
    panelists: existingRoster?.panelists ?? [],
  };
  return persistRosterWrite({
    eventId: input.eventId,
    seminarId: input.seminarId,
    ifMatchUpdatedAt: input.ifMatchUpdatedAt,
    nextRoster,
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