import { Prisma } from "@/lib/generated/prisma/client";
import { enrichPartnerWithEventCatalog } from "@/lib/partner-event-config";
import { portalLoginLookupFilter } from "@/lib/partner-login-identity";
import {
  mapPartnerEventLinks,
  mapPartnerEventPartnerships,
  mapPartnerEventStallAllocations,
  mapPartnerSeminarSlotAssignments,
  mapPartnerSourceToPrisma,
} from "@/lib/server/partner-prisma-import-map";
import {
  mapPrismaPartnerToApi,
  mapPrismaPartnersToApi,
  partnerPrismaIncludeWithStallAllocations,
  type PrismaPartnerRecord,
} from "@/lib/server/partner-prisma-map";
import {
  StallAllocationConflictError,
  StallAllocationValidationError,
} from "@/lib/partner-stall-allocation";
import { SEMINAR_WRONG_EVENT, SeminarAllocationWriteError } from "@/lib/seminar-allocation";
import { isPrismaUniqueConstraintError } from "@/lib/server/partner-prisma-map";
import { assertSeminarCapacityInTransaction } from "@/lib/server/seminar-capacity-lock";
import { prisma } from "@/lib/server/prisma";
import { listEventsForApi } from "@/lib/server/event-service";
import type { Partner } from "@/types";

const partnerInclude = partnerPrismaIncludeWithStallAllocations;

async function enrichPartners(partners: Partner[]): Promise<Partner[]> {
  const events = await listEventsForApi();
  return partners.map((partner) =>
    enrichPartnerWithEventCatalog(partner, events)
  );
}

async function assertPartnerRelationsValid(partner: Partner): Promise<void> {
  const eventIds = new Set([
    ...(partner.eventIds ?? []),
    ...(partner.eventPartnerships ?? []).map((row) => row.eventId),
    ...(partner.seminarSlotAssignments ?? []).map((row) => row.eventId),
  ]);
  const seminarIds = new Set(
    (partner.seminarSlotAssignments ?? []).map((row) => row.seminarId)
  );

  if (eventIds.size > 0) {
    const events = await prisma.event.findMany({
      where: { id: { in: [...eventIds] } },
      select: { id: true },
    });
    const found = new Set(events.map((event) => event.id));
    for (const eventId of eventIds) {
      if (!found.has(eventId)) {
        throw new Error(`Unknown event id: ${eventId}`);
      }
    }
  }

  if (seminarIds.size > 0) {
    const seminars = await prisma.seminar.findMany({
      where: { id: { in: [...seminarIds] } },
      select: { id: true, eventId: true },
    });
    const found = new Map(seminars.map((seminar) => [seminar.id, seminar.eventId]));
    for (const assignment of partner.seminarSlotAssignments ?? []) {
      if (assignment.slots <= 0) continue;
      if (found.get(assignment.seminarId) !== assignment.eventId) {
        throw new SeminarAllocationWriteError(400, SEMINAR_WRONG_EVENT);
      }
    }
  }

  for (const assignment of partner.seminarSlotAssignments ?? []) {
    const hasPartnership = mapPartnerEventPartnerships(partner).some(
      (row) => row.eventId === assignment.eventId
    );
    if (!hasPartnership) {
      throw new Error(
        `Seminar assignment references event ${assignment.eventId} without a partnership row`
      );
    }
  }
}

export async function applyPartnerInTransaction(
  tx: Prisma.TransactionClient,
  partner: Partner,
  options?: { skipUnifiedOccupancy?: boolean }
): Promise<void> {
  await assertSeminarCapacityInTransaction(tx, partner, options);
  const data = mapPartnerSourceToPrisma(partner);
  await tx.partner.update({
    where: { id: partner.id },
    data: {
      ...data,
      id: undefined,
      createdAt: undefined,
    },
  });
  await replacePartnerRelations(tx, partner);
}

async function replacePartnerRelations(
  tx: Prisma.TransactionClient,
  partner: Partner
): Promise<void> {
  await tx.partnerSeminarSlotAssignment.deleteMany({
    where: {
      partnership: {
        partnerId: partner.id,
      },
    },
  });
  await tx.partnerEventStallAllocation.deleteMany({
    where: {
      partnership: {
        partnerId: partner.id,
      },
    },
  });
  await tx.partnerEventPartnership.deleteMany({
    where: { partnerId: partner.id },
  });
  await tx.partnerEventLink.deleteMany({
    where: { partnerId: partner.id },
  });

  const eventLinks = mapPartnerEventLinks(partner);
  if (eventLinks.length > 0) {
    await tx.partnerEventLink.createMany({ data: eventLinks });
  }

  const partnerships = mapPartnerEventPartnerships(partner);
  if (partnerships.length > 0) {
    await tx.partnerEventPartnership.createMany({ data: partnerships });
  }

  const assignments = mapPartnerSeminarSlotAssignments(partner);
  if (assignments.length > 0) {
    await tx.partnerSeminarSlotAssignment.createMany({ data: assignments });
  }

  const stallAllocations = mapPartnerEventStallAllocations(partner);
  if (stallAllocations.length > 0) {
    await tx.partnerEventStallAllocation.createMany({ data: stallAllocations });
  }
}

export async function listPrismaPartners(): Promise<Partner[]> {
  const records = await prisma.partner.findMany({
    include: partnerInclude,
    orderBy: { updatedAt: "desc" },
  });
  return enrichPartners(mapPrismaPartnersToApi(records));
}

/** Occupancy helpers only — no portal JSON blobs or contact fields. */
export async function listPrismaPartnersForSeminarOccupancy(): Promise<Partner[]> {
  const records = await prisma.partner.findMany({
    select: {
      id: true,
      name: true,
      seminarSlotsConfirmedAt: true,
      eventPartnerships: {
        select: {
          eventId: true,
          seminarSlotCount: true,
          seminarSlotAssignments: {
            select: {
              seminarId: true,
              slots: true,
              seminarTitle: true,
              confirmedAt: true,
            },
          },
        },
      },
    },
    orderBy: { id: "asc" },
  });
  return records.map((record) => {
    const eventPartnerships = record.eventPartnerships.map((partnership) => ({
      eventId: partnership.eventId,
      deliverables: [],
      seminarSlotCount: partnership.seminarSlotCount ?? 0,
    }));
    const seminarSlotAssignments = record.eventPartnerships.flatMap((partnership) =>
      partnership.seminarSlotAssignments.map((assignment) => ({
        eventId: partnership.eventId,
        seminarId: assignment.seminarId,
        slots: assignment.slots,
        seminarTitle: assignment.seminarTitle ?? undefined,
        confirmedAt: assignment.confirmedAt?.toISOString() ?? null,
      }))
    );
    return {
      id: record.id,
      name: record.name,
      city: "",
      state: "",
      primaryContact: { name: "", designation: "", phone: "", email: "" },
      secondaryContact: { name: "", designation: "", phone: "", email: "" },
      eventIds: eventPartnerships.map((row) => row.eventId),
      relationshipOwner: {
        organization: "",
        managerName: "",
        managerPhone: "",
        managerEmail: "",
      },
      stage: "Confirmed",
      stageRemarks: [],
      eventPartnerships:
        eventPartnerships.length > 0 ? eventPartnerships : undefined,
      seminarSlotsConfirmedAt: record.seminarSlotsConfirmedAt?.toISOString(),
      seminarSlotAssignments:
        seminarSlotAssignments.length > 0 ? seminarSlotAssignments : undefined,
      createdAt: "1970-01-01T00:00:00.000Z",
      updatedAt: "1970-01-01T00:00:00.000Z",
    } satisfies Partner;
  });
}

export async function listPrismaPartnersByRelationshipSpocId(
  relationshipSpocId: string
): Promise<Partner[]> {
  const records = await prisma.partner.findMany({
    where: { relationshipSpocId },
    include: partnerInclude,
    orderBy: { updatedAt: "desc" },
  });
  return enrichPartners(mapPrismaPartnersToApi(records));
}

export async function getPrismaPartnerById(id: string): Promise<Partner | null> {
  const record = await prisma.partner.findUnique({
    where: { id },
    include: partnerInclude,
  });
  if (!record) return null;
  const [partner] = await enrichPartners([mapPrismaPartnerToApi(record)]);
  return partner ?? null;
}

export async function findPrismaPartnersByPortalLogin(
  login: string
): Promise<Partner[]> {
  const where = portalLoginLookupFilter(login);
  if (!where) return [];

  const records = await prisma.partner.findMany({
    where,
    include: partnerInclude,
  });

  return enrichPartners(mapPrismaPartnersToApi(records));
}

export async function createPrismaPartner(partner: Partner): Promise<Partner> {
  await assertPartnerRelationsValid(partner);
  const data = mapPartnerSourceToPrisma(partner);

  try {
    await prisma.$transaction(async (tx) => {
      await assertSeminarCapacityInTransaction(tx, partner);
      await tx.partner.create({ data });
      await replacePartnerRelations(tx, partner);
    });
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      throw new StallAllocationConflictError(
        "One or more stall numbers are already allocated to another partner for this event."
      );
    }
    throw error;
  }

  const created = await getPrismaPartnerById(partner.id);
  if (!created) {
    throw new Error(`Partner ${partner.id} was not found after create`);
  }
  return created;
}

export async function updatePrismaPartner(partner: Partner): Promise<Partner> {
  await assertPartnerRelationsValid(partner);
  const data = mapPartnerSourceToPrisma(partner);

  try {
    await prisma.$transaction(async (tx) => {
      await assertSeminarCapacityInTransaction(tx, partner);
      await tx.partner.update({
        where: { id: partner.id },
        data: {
          ...data,
          id: undefined,
          createdAt: undefined,
        },
      });
      await replacePartnerRelations(tx, partner);
    });
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      throw new StallAllocationConflictError(
        "One or more stall numbers are already allocated to another partner for this event."
      );
    }
    throw error;
  }

  const updated = await getPrismaPartnerById(partner.id);
  if (!updated) {
    throw new Error(`Partner ${partner.id} was not found after update`);
  }
  return updated;
}

export async function deletePrismaPartner(id: string): Promise<Partner[]> {
  await prisma.partner.delete({ where: { id } });
  return listPrismaPartners();
}

export async function prunePrismaPartnersForEventIds(
  validEventIds: Set<string>
): Promise<void> {
  const partners = await listPrismaPartners();
  for (const partner of partners) {
    const eventIds = partner.eventIds.filter((eventId) =>
      validEventIds.has(eventId)
    );
    const eventPartnerships = (partner.eventPartnerships ?? []).filter((row) =>
      validEventIds.has(row.eventId)
    );
    const seminarSlotAssignments = (partner.seminarSlotAssignments ?? []).filter(
      (row) => validEventIds.has(row.eventId)
    );

    const changed =
      eventIds.length !== partner.eventIds.length ||
      eventPartnerships.length !== (partner.eventPartnerships?.length ?? 0) ||
      seminarSlotAssignments.length !==
        (partner.seminarSlotAssignments?.length ?? 0);

    if (!changed) continue;

    await updatePrismaPartner({
      ...partner,
      eventIds,
      eventPartnerships,
      seminarSlotAssignments,
      updatedAt: new Date().toISOString(),
    });
  }
}

export type { PrismaPartnerRecord };
