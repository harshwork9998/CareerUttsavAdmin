import {
  buildPartnerSeatBlocks,
  mergeRosterWithPartnerSeats,
  type PartnerSeatBlock,
} from "@/lib/seminar-partner-seats";
import type { Partner, SeminarSessionRoster } from "@/types";

export const SEMINAR_OCCUPANCY_NONE = "None";

export type SeminarSeatOccupancy = {
  capacity: number | null;
  occupied: number;
  available: number | null;
  institutions: string[];
  occupancyLabel: string | null;
  occupiedByLabel: string;
};

function institutionForSeat(input: {
  speaker: { name?: string; organization?: string; partnerId?: string } | null;
  block?: PartnerSeatBlock;
}): string | null {
  if (input.block) {
    const org =
      input.speaker?.organization?.trim() || input.block.partner.name?.trim();
    return org || input.block.partner.name?.trim() || null;
  }
  const org = input.speaker?.organization?.trim();
  if (org) return org;
  return null;
}

export function isPanelistSeatOccupied(input: {
  seatIndex: number;
  blocks: PartnerSeatBlock[];
  speaker: {
    name?: string;
    organization?: string;
    partnerId?: string;
    contact?: string;
  } | null;
}): boolean {
  const block = input.blocks.find((row) => row.seatIndex === input.seatIndex);
  if (block) return true;
  const speaker = input.speaker;
  if (!speaker) return false;
  return Boolean(
    speaker.name?.trim() ||
      speaker.organization?.trim() ||
      speaker.partnerId?.trim() ||
      speaker.contact?.trim()
  );
}

export type PanelistSeatDotOccupancy = {
  capacity: number;
  filled: number;
  occupied: boolean[];
};

/** Per-seat occupancy for sidebar indicators (panelist capacity only; excludes moderator). */
export function panelistSeatDotOccupancy(input: {
  roster: SeminarSessionRoster | null;
  eventId: string;
  seminarId: string;
  panelistSlots: number | null | undefined;
  partners: readonly Partner[];
}): PanelistSeatDotOccupancy | null {
  if (
    input.panelistSlots == null ||
    !Number.isInteger(input.panelistSlots) ||
    input.panelistSlots < 0
  ) {
    return null;
  }
  const capacity = input.panelistSlots;
  if (capacity === 0) {
    return { capacity: 0, filled: 0, occupied: [] };
  }

  const merged = mergedRosterForOccupancy({
    roster: input.roster,
    eventId: input.eventId,
    seminarId: input.seminarId,
    panelistSlots: capacity,
    partners: input.partners,
  });
  const blocks = buildPartnerSeatBlocks(
    input.partners,
    input.eventId,
    input.seminarId,
    capacity
  );

  const occupied: boolean[] = [];
  let filled = 0;
  for (let seatIndex = 0; seatIndex < capacity; seatIndex += 1) {
    const speaker =
      merged.panelists.find((row) => (row.seatIndex ?? -1) === seatIndex) ??
      null;
    const isOccupied = isPanelistSeatOccupied({
      seatIndex,
      blocks,
      speaker,
    });
    occupied.push(isOccupied);
    if (isOccupied) filled += 1;
  }

  return { capacity, filled, occupied };
}

export function mergedRosterForOccupancy(input: {
  roster: SeminarSessionRoster | null;
  eventId: string;
  seminarId: string;
  panelistSlots: number;
  partners: readonly Partner[];
}): SeminarSessionRoster {
  return mergeRosterWithPartnerSeats(
    input.roster,
    input.eventId,
    input.seminarId,
    input.panelistSlots,
    input.partners
  );
}

export function computeSeminarSeatOccupancy(input: {
  eventId: string;
  seminarId: string;
  panelistSlots: number | null;
  roster: SeminarSessionRoster | null;
  partners: readonly Partner[];
}): SeminarSeatOccupancy {
  const capacity =
    typeof input.panelistSlots === "number" &&
    Number.isInteger(input.panelistSlots) &&
    input.panelistSlots >= 0
      ? input.panelistSlots
      : null;

  if (capacity === null) {
    return {
      capacity: null,
      occupied: 0,
      available: null,
      institutions: [],
      occupancyLabel: null,
      occupiedByLabel: SEMINAR_OCCUPANCY_NONE,
    };
  }

  const blocks = buildPartnerSeatBlocks(
    input.partners,
    input.eventId,
    input.seminarId,
    Math.max(capacity, 0)
  );
  const merged =
    capacity > 0
      ? mergedRosterForOccupancy({
          roster: input.roster,
          eventId: input.eventId,
          seminarId: input.seminarId,
          panelistSlots: capacity,
          partners: input.partners,
        })
      : null;

  const institutionsInOrder: string[] = [];
  let occupied = 0;
  for (let seatIndex = 0; seatIndex < capacity; seatIndex += 1) {
    const block = blocks.find((row) => row.seatIndex === seatIndex);
    const speaker =
      merged?.panelists.find((p) => (p.seatIndex ?? -1) === seatIndex) ??
      null;
    if (!isPanelistSeatOccupied({ seatIndex, blocks, speaker })) continue;
    occupied += 1;
    const institution = institutionForSeat({ speaker, block });
    if (institution) institutionsInOrder.push(institution);
  }

  const uniqueInstitutions = [...new Set(institutionsInOrder)];
  const available =
    capacity >= occupied ? capacity - occupied : 0;

  return {
    capacity,
    occupied,
    available,
    institutions: uniqueInstitutions,
    occupancyLabel: `${occupied}/${capacity} occupied`,
    occupiedByLabel:
      uniqueInstitutions.length > 0
        ? uniqueInstitutions.join(", ")
        : SEMINAR_OCCUPANCY_NONE,
  };
}

/** Seats occupied on a seminar excluding one partner's reserved blocks (for entitlement checks). */
export function occupiedSeatsExcludingPartner(input: {
  eventId: string;
  seminarId: string;
  panelistSlots: number | null;
  roster: SeminarSessionRoster | null;
  partners: readonly Partner[];
  excludePartnerId: string;
}): number {
  const capacity =
    typeof input.panelistSlots === "number" &&
    Number.isInteger(input.panelistSlots) &&
    input.panelistSlots >= 1
      ? input.panelistSlots
      : null;
  if (capacity === null) return 0;

  const blocks = buildPartnerSeatBlocks(
    input.partners,
    input.eventId,
    input.seminarId,
    capacity
  ).filter((block) => block.partner.id !== input.excludePartnerId);

  const merged = mergedRosterForOccupancy({
    roster: input.roster,
    eventId: input.eventId,
    seminarId: input.seminarId,
    panelistSlots: capacity,
    partners: input.partners,
  });

  let occupied = 0;
  for (let seatIndex = 0; seatIndex < capacity; seatIndex += 1) {
    const block = blocks.find((row) => row.seatIndex === seatIndex);
    const speaker = merged.panelists.find((p) => p.seatIndex === seatIndex) ?? null;
    const speakerWithoutExcludedPartner =
      speaker?.partnerId === input.excludePartnerId ? null : speaker;
    if (
      isPanelistSeatOccupied({
        seatIndex,
        blocks: block ? [block] : [],
        speaker: speakerWithoutExcludedPartner,
      })
    ) {
      occupied += 1;
    }
  }
  return occupied;
}

export function rosterMapBySeminar(
  rosters: readonly SeminarSessionRoster[]
): Map<string, SeminarSessionRoster> {
  const map = new Map<string, SeminarSessionRoster>();
  for (const roster of rosters) {
    map.set(`${roster.eventId}:${roster.seminarId}`, roster);
  }
  return map;
}