import { DEFAULT_PARTIAL_ATTEMPT_STATUSES } from "@/lib/registration-attempt";
import {
  consolidatePartialRegistrationAttempts,
  partialConsolidationKey,
  type ConsolidatedPartialRegistration,
} from "@/lib/partial-registration-consolidation";
import { prisma } from "@/lib/server/prisma";
import { listRegistrationAttempts } from "@/lib/server/registration-attempt-store";
import { isPrismaRegistrationPersistence } from "@/lib/server/registration-persistence-mode";
import { loadRawRegistrations } from "@/lib/server/registrations-persistence";
import { normalizeRegistrationPhone } from "@/lib/registration-duplicates";
import { isStudentRegistration } from "@/lib/registration-kinds";

async function completedStudentPhonesByEvent(): Promise<Map<string, Set<string>>> {
  const map = new Map<string, Set<string>>();

  if (isPrismaRegistrationPersistence()) {
    const rows = await prisma.registration.findMany({
      where: { kind: "student" },
      select: { eventId: true, phoneLast10: true },
    });
    for (const row of rows) {
      const phone = row.phoneLast10?.trim() ?? "";
      if (phone.length < 10) continue;
      const set = map.get(row.eventId) ?? new Set<string>();
      set.add(phone);
      map.set(row.eventId, set);
    }
    return map;
  }

  for (const registration of loadRawRegistrations()) {
    if (!isStudentRegistration(registration)) continue;
    const phone = normalizeRegistrationPhone(registration.phone);
    if (phone.length < 10) continue;
    const set = map.get(registration.eventId) ?? new Set<string>();
    set.add(phone);
    map.set(registration.eventId, set);
  }
  return map;
}

async function loadDismissalsByKey(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!isPrismaRegistrationPersistence()) return map;

  const rows = await prisma.partialRegistrationDismissal.findMany({
    select: { eventId: true, phoneLast10: true, dismissedAt: true },
  });
  for (const row of rows) {
    map.set(
      partialConsolidationKey(row.eventId, row.phoneLast10),
      row.dismissedAt.toISOString()
    );
  }
  return map;
}

async function loadRemarksByKey(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!isPrismaRegistrationPersistence()) return map;

  const rows = await prisma.partialRegistrationRemark.findMany({
    select: { eventId: true, phoneLast10: true, remarks: true },
  });
  for (const row of rows) {
    map.set(
      partialConsolidationKey(row.eventId, row.phoneLast10),
      row.remarks
    );
  }
  return map;
}

export async function listConsolidatedPartialRegistrationsForApi(): Promise<
  ConsolidatedPartialRegistration[]
> {
  const [attempts, completedPhones, dismissals, remarks] = await Promise.all([
    listRegistrationAttempts({ statuses: DEFAULT_PARTIAL_ATTEMPT_STATUSES }),
    completedStudentPhonesByEvent(),
    loadDismissalsByKey(),
    loadRemarksByKey(),
  ]);

  return consolidatePartialRegistrationAttempts({
    attempts,
    completedStudentPhonesByEvent: completedPhones,
    dismissalsByKey: dismissals,
    remarksByKey: remarks,
  });
}

export async function upsertPartialRegistrationRemarks(input: {
  eventId: string;
  phoneLast10: string;
  remarks: string;
  updatedById?: string | null;
}): Promise<void> {
  if (!isPrismaRegistrationPersistence()) return;
  const phoneLast10 = input.phoneLast10.trim();
  const eventId = input.eventId.trim();
  if (phoneLast10.length < 10 || !eventId) {
    throw new Error("Invalid partial registration identity");
  }

  await prisma.partialRegistrationRemark.upsert({
    where: {
      eventId_phoneLast10: { eventId, phoneLast10 },
    },
    create: {
      eventId,
      phoneLast10,
      remarks: input.remarks,
      updatedById: input.updatedById ?? null,
      updatedAt: new Date(),
    },
    update: {
      remarks: input.remarks,
      updatedById: input.updatedById ?? null,
    },
  });
}

export async function dismissConsolidatedPartialRegistration(input: {
  eventId: string;
  phoneLast10: string;
  dismissedById?: string | null;
}): Promise<void> {
  if (!isPrismaRegistrationPersistence()) return;
  const phoneLast10 = input.phoneLast10.trim();
  const eventId = input.eventId.trim();
  if (phoneLast10.length < 10 || !eventId) {
    throw new Error("Invalid partial registration identity");
  }

  const now = new Date();
  await prisma.partialRegistrationDismissal.upsert({
    where: {
      eventId_phoneLast10: { eventId, phoneLast10 },
    },
    create: {
      eventId,
      phoneLast10,
      dismissedAt: now,
      dismissedById: input.dismissedById ?? null,
    },
    update: {
      dismissedAt: now,
      dismissedById: input.dismissedById ?? null,
    },
  });
}

export function parsePartialConsolidationKey(
  key: string
): { eventId: string; phoneLast10: string } | null {
  const trimmed = key.trim();
  const separator = trimmed.indexOf(":");
  if (separator <= 0 || separator >= trimmed.length - 1) return null;
  const eventId = trimmed.slice(0, separator);
  const phoneLast10 = trimmed.slice(separator + 1);
  if (phoneLast10.length < 10) return null;
  return { eventId, phoneLast10 };
}