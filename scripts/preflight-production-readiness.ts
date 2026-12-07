/**
 * Production preflight (read-only). Loads secrets via the same dotenv path as Prisma CLI.
 *
 * Usage (on server):
 *   cd /var/www/careeruttsav/admin
 *   /home/ubuntu/.nvm/versions/node/v22.22.3/bin/npx tsx scripts/preflight-production-readiness.ts
 *
 * Does not print DATABASE_URL or other credentials.
 */
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { getPartnerPersistenceMode } from "../lib/server/partner-persistence-mode";
import { getSeminarRosterPersistenceMode } from "../lib/server/seminar-roster-persistence-mode";
import { createPortalStorageAdminClient, readPortalStorageBucket } from "../lib/server/partner-portal-storage";
import { computeSeminarSeatOccupancy } from "../lib/seminar-seat-occupancy";
import { mapPrismaPartnersToApi } from "../lib/server/partner-prisma-map";
import { mapPrismaSeminarRosterToApi } from "../lib/server/seminar-roster-reconciliation";
import { classifyCategoryPhoneDuplicateGroup } from "../lib/registration-legacy-phone-duplicates";
import type { Partner, SeminarSessionRoster } from "../types";

loadEnv({ path: path.join(process.cwd(), ".env.local") });

type DupRow = {
  category: string;
  duplicate_groups: bigint;
  affected_registration_rows: bigint;
};

type InvalidContactRow = {
  category: string;
  rows_with_contact_but_no_valid_last10: bigint;
};

type DuplicateGroupRow = {
  category: string;
  eventId: string;
  registration_ids: string[];
  rows_in_group: bigint;
};

type OccupancyConflict = {
  eventId: string;
  seminarId: string;
  title: string | null;
  panelistSlots: number;
  occupied: number;
  occupancyLabel: string | null;
};

function persistenceSummary() {
  const partner = getPartnerPersistenceMode();
  const roster = getSeminarRosterPersistenceMode();
  return {
    partnerPersistence: partner,
    seminarRosterPersistence: roster,
    seminarTransactionsReady: partner === "prisma" && roster === "prisma",
  };
}

function storageSummary() {
  const client = createPortalStorageAdminClient();
  const bucket = readPortalStorageBucket();
  return {
    supabaseUrlConfigured: Boolean(process.env.SUPABASE_URL?.trim()),
    supabasePrivilegedKeyConfigured: Boolean(
      process.env.SUPABASE_SECRET_KEY?.trim() ||
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    ),
    portalStorageBucket: bucket,
    storageClientReady: Boolean(client),
  };
}

function createPrismaClient(): PrismaClient | null {
  if (!process.env.DATABASE_URL?.trim()) return null;
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
}

async function runDuplicateAssessment(
  client: { $queryRawUnsafe: PrismaClient["$queryRawUnsafe"] }
): Promise<{ byCategory: DupRow[]; invalidContacts: InvalidContactRow[] }> {
  const sqlPath = path.join(
    process.cwd(),
    "scripts",
    "assess-registration-phone-duplicates.sql"
  );
  const script = fs.readFileSync(sqlPath, "utf8");
  const [summaryPart, invalidPart] = script.split(/\n\n-- Rows with/);

  const byCategory = await client.$queryRawUnsafe<DupRow[]>(
    `${summaryPart.trim().replace(/;+\s*$/, "")};`
  );
  const invalidContacts = invalidPart
    ? await client.$queryRawUnsafe<InvalidContactRow[]>(
        `${invalidPart.trim().replace(/^[^\n]*\n/, "").replace(/;+\s*$/, "")};`
      )
    : [];
  return { byCategory, invalidContacts };
}

async function runDuplicateGroupDetail(
  client: { $queryRawUnsafe: PrismaClient["$queryRawUnsafe"] }
): Promise<DuplicateGroupRow[]> {
  const sqlPath = path.join(
    process.cwd(),
    "scripts",
    "assess-registration-phone-duplicate-groups.sql"
  );
  const script = fs.readFileSync(sqlPath, "utf8");
  return client.$queryRawUnsafe<DuplicateGroupRow[]>(
    `${script.trim().replace(/;+\s*$/, "")};`
  );
}

function partitionDuplicateGroups(groups: DuplicateGroupRow[]): {
  approvedLegacy: { category: string; eventId: string; registrationIds: string[] }[];
  unexpected: { category: string; eventId: string; registrationIds: string[] }[];
} {
  const approvedLegacy: {
    category: string;
    eventId: string;
    registrationIds: string[];
  }[] = [];
  const unexpected: {
    category: string;
    eventId: string;
    registrationIds: string[];
  }[] = [];

  for (const row of groups) {
    const registrationIds = row.registration_ids ?? [];
    const bucket =
      classifyCategoryPhoneDuplicateGroup(row.category, registrationIds) ===
      "approved_legacy"
        ? approvedLegacy
        : unexpected;
    bucket.push({
      category: row.category,
      eventId: row.eventId,
      registrationIds,
    });
  }
  return { approvedLegacy, unexpected };
}

async function runUnifiedOccupancyCheck(
  prisma: PrismaClient
): Promise<OccupancyConflict[]> {
  const [events, partnerRecords, rosterRecords] = await Promise.all([
    prisma.event.findMany({
      select: {
        id: true,
        seminars: {
          select: {
            id: true,
            title: true,
            panelistSlots: true,
          },
        },
      },
    }),
    prisma.partner.findMany({
      include: {
        eventLinks: true,
        eventPartnerships: {
          include: {
            seminarSlotAssignments: true,
          },
        },
      },
    }),
    prisma.seminarSessionRoster.findMany(),
  ]);

  const partners: Partner[] = mapPrismaPartnersToApi(partnerRecords);
  const rosters = new Map<string, SeminarSessionRoster>();
  for (const row of rosterRecords) {
    const roster = mapPrismaSeminarRosterToApi(row as never);
    rosters.set(`${roster.eventId}:${roster.seminarId}`, roster);
  }

  const conflicts: OccupancyConflict[] = [];
  for (const event of events) {
    for (const seminar of event.seminars ?? []) {
      const capacity = seminar.panelistSlots;
      if (capacity == null || capacity < 0) continue;
      const occ = computeSeminarSeatOccupancy({
        eventId: event.id,
        seminarId: seminar.id,
        panelistSlots: capacity,
        roster: rosters.get(`${event.id}:${seminar.id}`) ?? null,
        partners,
      });
      if (capacity > 0 && occ.occupied > capacity) {
        conflicts.push({
          eventId: event.id,
          seminarId: seminar.id,
          title: seminar.title,
          panelistSlots: capacity,
          occupied: occ.occupied,
          occupancyLabel: occ.occupancyLabel,
        });
      }
    }
  }
  conflicts.sort((a, b) => a.eventId.localeCompare(b.eventId));
  return conflicts;
}

function bigintToNumber(value: bigint): number {
  return Number(value);
}

async function main(): Promise<void> {
  const out: Record<string, unknown> = {
    ok: true,
    persistence: persistenceSummary(),
    storage: storageSummary(),
    databaseConnected: false,
    registrationDuplicates: null as unknown,
    seminarOccupancyConflicts: [] as OccupancyConflict[],
    warnings: [] as string[],
  };

  const prisma = createPrismaClient();
  if (!prisma) {
    out.ok = false;
    (out.warnings as string[]).push("DATABASE_URL is not configured");
    console.log(JSON.stringify(out, null, 2));
    process.exit(1);
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    out.databaseConnected = true;

    await prisma.$transaction(async (tx) => {
      const dup = await runDuplicateAssessment(tx);
      const groupRows = await runDuplicateGroupDetail(tx);
      const partitioned = partitionDuplicateGroups(groupRows);
      out.registrationDuplicates = {
        byCategory: dup.byCategory.map((row) => ({
          category: row.category,
          duplicateGroups: bigintToNumber(row.duplicate_groups),
          affectedRegistrationRows: bigintToNumber(row.affected_registration_rows),
        })),
        approvedLegacyGroups: partitioned.approvedLegacy,
        unexpectedDuplicateGroups: partitioned.unexpected,
        contactPresentInvalidLast10: dup.invalidContacts.map((row) => ({
          category: row.category,
          rows: bigintToNumber(row.rows_with_contact_but_no_valid_last10),
        })),
      };
    });

    if (
      getPartnerPersistenceMode() === "prisma" &&
      getSeminarRosterPersistenceMode() === "prisma"
    ) {
      out.seminarOccupancyConflicts = await runUnifiedOccupancyCheck(prisma);
    } else {
      (out.warnings as string[]).push(
        "Seminar unified occupancy check skipped until both persistence modes are prisma"
      );
    }
  } finally {
    await prisma.$disconnect();
  }

  const duplicateDetail = out.registrationDuplicates as {
    unexpectedDuplicateGroups?: { category: string; eventId: string }[];
    approvedLegacyGroups?: { category: string; eventId: string }[];
  } | null;
  if ((duplicateDetail?.unexpectedDuplicateGroups?.length ?? 0) > 0) {
    (out.warnings as string[]).push(
      "Unexpected registration duplicate groups detected; resolve before applying Batch 1 migration unique indexes"
    );
  }
  if ((out.seminarOccupancyConflicts as OccupancyConflict[]).length > 0) {
    (out.warnings as string[]).push("Seminar occupancy exceeds configured capacity");
  }

  console.log(JSON.stringify(out, null, 2));
}

main().catch((error) => {
  console.error(
    JSON.stringify({
      ok: false,
      error: error instanceof Error ? error.message : "preflight_failed",
    })
  );
  process.exit(1);
});