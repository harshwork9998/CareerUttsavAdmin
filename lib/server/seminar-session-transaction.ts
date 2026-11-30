import { Prisma } from "@/lib/generated/prisma/client";
import { SEMINAR_FULL } from "@/lib/seminar-allocation";
import { computeSeminarSeatOccupancy } from "@/lib/seminar-seat-occupancy";
import {
  mapPrismaPartnerToApi,
  type PrismaPartnerRecord,
} from "@/lib/server/partner-prisma-map";
import { isPrismaPartnerPersistence } from "@/lib/server/partner-persistence-mode";
import { applyPartnerInTransaction } from "@/lib/server/partner-prisma-store";
import { isPrismaSeminarRosterPersistence } from "@/lib/server/seminar-roster-persistence-mode";
import { mapOptionalSeminarRosterTextField } from "@/lib/server/seminar-roster-prisma-import-map";
import { mapPrismaSeminarRosterToApi } from "@/lib/server/seminar-roster-reconciliation";
import { prisma } from "@/lib/server/prisma";
import type { Partner, SeminarSessionRoster } from "@/types";

export const SEMINAR_SESSION_STALE =
  "This seminar roster was updated elsewhere. Refresh and try again.";

const partnerInclude = {
  eventLinks: true,
  eventPartnerships: {
    include: {
      seminarSlotAssignments: true,
    },
  },
} satisfies Prisma.PartnerInclude;

export type SeminarSessionTxContext = {
  panelistSlots: number | null;
  existingRoster: SeminarSessionRoster | null;
  partners: Partner[];
};

export class SeminarSessionWriteConflict extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type SeminarSessionWriteBody = {
  nextRoster: SeminarSessionRoster;
  partnerDrafts?: Map<string, Partner>;
};

export function supportsSeminarSessionTransactions(): boolean {
  return isPrismaSeminarRosterPersistence() && isPrismaPartnerPersistence();
}

function rosterStale(
  existing: SeminarSessionRoster | null,
  ifMatchUpdatedAt?: string | null
): boolean {
  if (!ifMatchUpdatedAt?.trim()) return false;
  if (!existing?.updatedAt) return false;
  return existing.updatedAt !== ifMatchUpdatedAt.trim();
}

function toModeratorJson(
  moderator: SeminarSessionRoster["moderator"]
): Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue {
  if (moderator === null || moderator === undefined) {
    return Prisma.JsonNull;
  }
  return moderator as unknown as Prisma.InputJsonValue;
}

function toPanelistsJson(
  panelists: SeminarSessionRoster["panelists"]
): Prisma.InputJsonValue {
  return panelists as unknown as Prisma.InputJsonValue;
}

function mergePartnersDraft(
  partners: Partner[],
  drafts: Map<string, Partner>
): Partner[] {
  return partners.map((row) => drafts.get(row.id) ?? row);
}

function assertNextOccupancy(
  eventId: string,
  seminarId: string,
  panelistSlots: number | null,
  nextRoster: SeminarSessionRoster,
  partners: Partner[]
): void {
  if (panelistSlots == null || panelistSlots < 0) return;
  const occ = computeSeminarSeatOccupancy({
    eventId,
    seminarId,
    panelistSlots,
    roster: nextRoster,
    partners,
  });
  if (panelistSlots > 0 && occ.occupied > panelistSlots) {
    throw new SeminarSessionWriteConflict(409, SEMINAR_FULL);
  }
}

export async function runSeminarSessionTransaction<T>(
  input: {
    eventId: string;
    seminarId: string;
    ifMatchUpdatedAt?: string | null;
  },
  work: (ctx: SeminarSessionTxContext) => Promise<SeminarSessionWriteBody & { value: T }>
): Promise<{ value: T; roster: SeminarSessionRoster }> {
  if (!supportsSeminarSessionTransactions()) {
    throw new Error("Seminar session transactions require Prisma persistence");
  }

  return prisma.$transaction(async (tx) => {
    const seminar = await tx.seminar.findFirst({
      where: { id: input.seminarId, eventId: input.eventId },
      select: { id: true, eventId: true, panelistSlots: true },
    });
    if (!seminar) {
      throw new SeminarSessionWriteConflict(
        400,
        "Seminar session is not linked to a current event"
      );
    }

    await tx.$queryRaw`
      SELECT "id" FROM "seminars"
      WHERE "id" = ${input.seminarId} AND "eventId" = ${input.eventId}
      FOR UPDATE
    `;

    const existingRow = await tx.seminarSessionRoster.findUnique({
      where: {
        eventId_seminarId: {
          eventId: input.eventId,
          seminarId: input.seminarId,
        },
      },
    });
    if (existingRow) {
      await tx.$queryRaw`
        SELECT "eventId" FROM "seminar_session_rosters"
        WHERE "eventId" = ${input.eventId} AND "seminarId" = ${input.seminarId}
        FOR UPDATE
      `;
    }

    const partnerRecords = await tx.partner.findMany({ include: partnerInclude });
    const partners = partnerRecords.map((row) =>
      mapPrismaPartnerToApi(row as PrismaPartnerRecord)
    );
    const existingRoster = existingRow
      ? mapPrismaSeminarRosterToApi(existingRow as never)
      : null;

    if (rosterStale(existingRoster, input.ifMatchUpdatedAt)) {
      throw new SeminarSessionWriteConflict(409, SEMINAR_SESSION_STALE);
    }

    const { value, nextRoster, partnerDrafts } = await work({
      panelistSlots: seminar.panelistSlots,
      existingRoster,
      partners,
    });

    const partnersForOcc = partnerDrafts
      ? mergePartnersDraft(partners, partnerDrafts)
      : partners;

    assertNextOccupancy(
      input.eventId,
      input.seminarId,
      seminar.panelistSlots,
      nextRoster,
      partnersForOcc
    );

    if (partnerDrafts) {
      for (const partner of partnerDrafts.values()) {
        await applyPartnerInTransaction(tx, partner, { skipUnifiedOccupancy: true });
      }
    }

    const updatedAt = new Date();
    const row = await tx.seminarSessionRoster.upsert({
      where: {
        eventId_seminarId: {
          eventId: input.eventId,
          seminarId: input.seminarId,
        },
      },
      create: {
        eventId: input.eventId,
        seminarId: input.seminarId,
        moderator: toModeratorJson(nextRoster.moderator),
        panelists: toPanelistsJson(nextRoster.panelists),
        topicBrief: mapOptionalSeminarRosterTextField(nextRoster.topicBrief),
        notes: mapOptionalSeminarRosterTextField(nextRoster.notes),
        updatedAt,
      },
      update: {
        moderator: toModeratorJson(nextRoster.moderator),
        panelists: toPanelistsJson(nextRoster.panelists),
        topicBrief: mapOptionalSeminarRosterTextField(nextRoster.topicBrief),
        notes: mapOptionalSeminarRosterTextField(nextRoster.notes),
        updatedAt,
      },
    });

    return {
      value,
      roster: mapPrismaSeminarRosterToApi(row as never),
    };
  });
}

export async function upsertRosterInSeminarTransaction(
  roster: SeminarSessionRoster,
  options?: { ifMatchUpdatedAt?: string | null; preservePanelists?: boolean }
): Promise<SeminarSessionRoster> {
  const { roster: saved } = await runSeminarSessionTransaction(
    {
      eventId: roster.eventId,
      seminarId: roster.seminarId,
      ifMatchUpdatedAt: options?.ifMatchUpdatedAt,
    },
    async (ctx) => {
      const nextRoster: SeminarSessionRoster = {
        ...roster,
        panelists:
          options?.preservePanelists && ctx.existingRoster
            ? ctx.existingRoster.panelists
            : roster.panelists,
      };
      return { value: nextRoster, nextRoster };
    }
  );
  return saved;
}