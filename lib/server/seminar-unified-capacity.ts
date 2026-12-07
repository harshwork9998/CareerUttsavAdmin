import { SEMINAR_FULL } from "@/lib/seminar-allocation";
import { computeSeminarSeatOccupancy } from "@/lib/seminar-seat-occupancy";
import {
  mapPrismaPartnerToApi,
  partnerPrismaIncludeForSeminarOccupancy,
  type PrismaPartnerSeminarOccupancyRecord,
} from "@/lib/server/partner-prisma-map";
import { mapPrismaSeminarRosterToApi } from "@/lib/server/seminar-roster-reconciliation";
import type { Partner, SeminarSessionRoster } from "@/types";

export class SeminarUnifiedCapacityError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type SeminarOccupancySeminarRow = {
  id: string;
  eventId: string;
  panelistSlots: number | null;
};

type SeminarOccupancyRosterRow = {
  eventId: string;
  seminarId: string;
  panelists: unknown;
  moderator: unknown;
  topicBrief: string | null;
  notes: string | null;
  updatedAt: Date;
};

/**
 * Transaction surface for unified seminar seat occupancy (no stall allocation fetch).
 * Compatible with Prisma transaction clients and unit-test doubles.
 */
export type SeminarUnifiedCapacityTransaction = {
  partner: {
    findMany: (args: {
      include: typeof partnerPrismaIncludeForSeminarOccupancy;
    }) => Promise<PrismaPartnerSeminarOccupancyRecord[]>;
  };
  seminar: {
    findMany: (args: {
      where: { id: { in: string[] } };
      select: { id: true; eventId: true; panelistSlots: true };
    }) => Promise<SeminarOccupancySeminarRow[]>;
  };
  seminarSessionRoster: {
    findMany: (args: {
      where: { seminarId: { in: string[] } };
    }) => Promise<SeminarOccupancyRosterRow[]>;
  };
};

export async function assertUnifiedSeminarOccupancyInTransaction(
  tx: SeminarUnifiedCapacityTransaction,
  seminarIds: readonly string[],
  nextPartner?: Partner
): Promise<void> {
  const ids = [...new Set(seminarIds.filter(Boolean))].sort();
  if (ids.length === 0) return;

  const [seminarRows, rosterRows, partnerRecords] = await Promise.all([
    tx.seminar.findMany({
      where: { id: { in: ids } },
      select: { id: true, eventId: true, panelistSlots: true },
    }),
    tx.seminarSessionRoster.findMany({
      where: { seminarId: { in: ids } },
    }),
    tx.partner.findMany({ include: partnerPrismaIncludeForSeminarOccupancy }),
  ]);

  const partners: Partner[] = partnerRecords.map(mapPrismaPartnerToApi);
  const partnersForOcc = nextPartner
    ? partners.map((row) => (row.id === nextPartner.id ? nextPartner : row))
    : partners;

  const rosterBySeminar = new Map<string, SeminarSessionRoster>();
  for (const row of rosterRows) {
    rosterBySeminar.set(row.seminarId, mapPrismaSeminarRosterToApi(row as never));
  }

  for (const seminar of seminarRows) {
    const capacity = seminar.panelistSlots;
    if (capacity == null || capacity < 0) continue;
    const occ = computeSeminarSeatOccupancy({
      eventId: seminar.eventId,
      seminarId: seminar.id,
      panelistSlots: capacity,
      roster: rosterBySeminar.get(seminar.id) ?? null,
      partners: partnersForOcc,
    });
    if (capacity > 0 && occ.occupied > capacity) {
      throw new SeminarUnifiedCapacityError(409, SEMINAR_FULL);
    }
  }
}