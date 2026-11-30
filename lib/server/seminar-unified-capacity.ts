import { Prisma } from "@/lib/generated/prisma/client";
import { SEMINAR_FULL } from "@/lib/seminar-allocation";
import { computeSeminarSeatOccupancy } from "@/lib/seminar-seat-occupancy";
import {
  mapPrismaPartnerToApi,
  type PrismaPartnerRecord,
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

const partnerInclude = {
  eventLinks: true,
  eventPartnerships: {
    include: {
      seminarSlotAssignments: true,
    },
  },
} satisfies Prisma.PartnerInclude;

export type SeminarUnifiedCapacityTransaction = {
  partner: {
    findMany: (args: {
      include: typeof partnerInclude;
    }) => Promise<PrismaPartnerRecord[]>;
  };
  seminar: {
    findMany: (args: {
      where: { id: { in: string[] } };
      select: { id: true; eventId: true; panelistSlots: true };
    }) => Promise<
      Array<{ id: string; eventId: string; panelistSlots: number | null }>
    >;
  };
  seminarSessionRoster: {
    findMany: (args: {
      where: { seminarId: { in: string[] } };
    }) => Promise<
      Array<{
        eventId: string;
        seminarId: string;
        panelists: unknown;
        moderator: unknown;
        topicBrief: string | null;
        notes: string | null;
        updatedAt: Date;
      }>
    >;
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
    tx.partner.findMany({ include: partnerInclude }),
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