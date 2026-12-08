import type { PrismaClient } from "@/lib/generated/prisma/client";

import { TARGET_EVENT_ID } from "./aliases";
import type { PreferenceInputRow, SeminarMasterRow } from "./types";

export async function loadEvt001SeminarMasters(
  prisma: PrismaClient
): Promise<SeminarMasterRow[]> {
  return prisma.seminar.findMany({
    where: { eventId: TARGET_EVENT_ID },
    select: { id: true, title: true, panelistSlots: true },
    orderBy: { id: "asc" },
  });
}

export async function loadConfirmedStudentPreferences(
  prisma: PrismaClient,
  eventId: string
): Promise<PreferenceInputRow[]> {
  const rows = await prisma.registrationSeminar.findMany({
    where: {
      registration: {
        eventId,
        kind: "student",
        status: "Confirmed",
      },
    },
    select: {
      id: true,
      registrationId: true,
      seminarId: true,
      seminarTitle: true,
      registration: {
        select: {
          id: true,
          registrationNumber: true,
          eventId: true,
          kind: true,
          status: true,
          source: true,
        },
      },
    },
    orderBy: [{ registrationId: "asc" }, { id: "asc" }],
  });

  return rows.map((row) => ({
    id: row.id,
    registrationId: row.registrationId,
    registrationNumber: row.registration.registrationNumber,
    seminarId: row.seminarId,
    seminarTitle: row.seminarTitle,
    registration: {
      id: row.registration.id,
      registrationNumber: row.registration.registrationNumber,
      eventId: row.registration.eventId,
      kind: row.registration.kind,
      status: row.registration.status,
      source: row.registration.source,
    },
  }));
}

export async function lockConfirmedStudentRegistrationsForEvent(
  tx: PrismaClient,
  eventId: string
): Promise<void> {
  await tx.$executeRaw`
    SELECT r.id
    FROM registrations r
    WHERE r."eventId" = ${eventId}
      AND r.kind = 'student'
      AND r.status = 'Confirmed'
    FOR UPDATE
  `;
}

export async function lockConfirmedStudentPreferenceRowsForEvent(
  tx: PrismaClient,
  eventId: string
): Promise<void> {
  await lockConfirmedStudentRegistrationsForEvent(tx, eventId);
  await tx.$executeRaw`
    SELECT rs.id
    FROM registration_seminars rs
    INNER JOIN registrations r ON r.id = rs."registrationId"
    WHERE r."eventId" = ${eventId}
      AND r.kind = 'student'
      AND r.status = 'Confirmed'
    FOR UPDATE OF rs
  `;
}