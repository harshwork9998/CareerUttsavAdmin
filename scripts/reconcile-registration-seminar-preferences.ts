/**
 * evt-001 student registration_seminars reconciliation (alias + linkage repair).
 *
 * Usage:
 *   npx tsx scripts/reconcile-registration-seminar-preferences.ts --dry-run
 *   npx tsx scripts/reconcile-registration-seminar-preferences.ts --apply \
 *     --confirm-event-id evt-001 --fingerprint <sha256> \
 *     --manifest-out tmp/seminar-preference-recon-manifest.json \
 *     --i-confirm-database-backup
 *
 *   npx tsx scripts/reconcile-registration-seminar-preferences.ts --rollback \
 *     --manifest tmp/seminar-preference-recon-manifest.json
 */
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { TARGET_EVENT_ID } from "../lib/server/seminar-preference-reconciliation/aliases";
import {
  type DatabaseDestinationExpectation,
  parseDatabaseUrlSafe,
} from "../lib/server/seminar-preference-reconciliation/database-destination";
import {
  applyReconciliationOperations,
  rollbackFromManifest,
  withReadOnlyReconciliationTransaction,
  withReconciliationTransaction,
} from "../lib/server/seminar-preference-reconciliation/execute";
import {
  finalizeCommittedManifest,
  markManifestApplyFailed,
  persistPendingManifest,
  readManifestForRollback,
} from "../lib/server/seminar-preference-reconciliation/manifest";
import {
  loadConfirmedStudentPreferences,
  lockConfirmedStudentPreferenceRowsForEvent,
} from "../lib/server/seminar-preference-reconciliation/load";
import {
  buildSeminarPreferenceReconciliationPlan,
  planHasBlockingIssues,
} from "../lib/server/seminar-preference-reconciliation/plan";
import type {
  ManifestDatabaseDestination,
  ReconciliationManifest,
} from "../lib/server/seminar-preference-reconciliation/types";
import {
  assertDatabaseDestination,
  validatePostApplyFromDatabase,
  validatePostApplyInMemory,
} from "../lib/server/seminar-preference-reconciliation/validate";

loadEnv({ path: path.join(process.cwd(), ".env.local") });

type CliMode = "dry_run" | "apply" | "rollback";

type ParsedArgs = {
  mode: CliMode;
  eventId: string;
  confirmEventId?: string;
  fingerprint?: string;
  manifestPath?: string;
  manifestOut?: string;
  destinationExpectation: DatabaseDestinationExpectation;
  backupConfirmed: boolean;
};

function printUsage(): never {
  console.error(
    [
      "Modes:",
      "  --dry-run (default)",
      "  --apply --confirm-event-id evt-001 --fingerprint <sha256>",
      "          --manifest-out <path> --i-confirm-database-backup",
      "  --rollback --manifest <path>",
      "",
      "Database destination safety (never supplies credentials):",
      "  --expected-hostname <host>",
      "  --expected-port <port>",
      "  --expected-database <name>",
      "  --expected-supabase-project-ref <ref>",
      "",
      "Options:",
      "  --event-id evt-001",
    ].join("\n")
  );
  process.exit(1);
}

function parseArgs(argv: string[]): ParsedArgs {
  const dryRun = argv.includes("--dry-run");
  const apply = argv.includes("--apply");
  const rollback = argv.includes("--rollback");
  const modes = [dryRun, apply, rollback].filter(Boolean).length;
  if (modes !== 1) printUsage();

  const readValue = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    if (index === -1) return undefined;
    return argv[index + 1];
  };

  return {
    mode: rollback ? "rollback" : apply ? "apply" : "dry_run",
    eventId: readValue("--event-id") ?? TARGET_EVENT_ID,
    confirmEventId: readValue("--confirm-event-id"),
    fingerprint: readValue("--fingerprint"),
    manifestPath: readValue("--manifest"),
    manifestOut: readValue("--manifest-out"),
    destinationExpectation: {
      hostname: readValue("--expected-hostname"),
      port: readValue("--expected-port"),
      database: readValue("--expected-database"),
      supabaseProjectRef: readValue("--expected-supabase-project-ref"),
    },
    backupConfirmed: argv.includes("--i-confirm-database-backup"),
  };
}

function createPrismaClient(): PrismaClient {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set in .env.local");
  }
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
}

function printBlockingDiagnostics(
  report: ReturnType<typeof buildSeminarPreferenceReconciliationPlan>
): void {
  if (report.missingSeminarIdCount > 0) {
    console.log(`missing seminarId rows: ${report.missingSeminarIdCount}`);
  }
  if (report.invalidSeminarIdCount > 0) {
    console.log(`invalid seminarId rows: ${report.invalidSeminarIdCount}`);
  }

  const issueCounts = new Map<string, number>();
  for (const issue of report.issues) {
    issueCounts.set(issue.code, (issueCounts.get(issue.code) ?? 0) + 1);
  }
  if (issueCounts.size > 0) {
    console.log("blocking issue codes:");
    for (const [code, count] of [...issueCounts.entries()].sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      console.log(`  ${code}: ${count}`);
    }
  }

  const fundingMissing = report.issues.filter(
    (issue) => issue.code === "funding_correction_missing_target"
  );
  if (fundingMissing.length > 0) {
    console.log(`funding correction missing targets: ${fundingMissing.length}`);
    for (const issue of fundingMissing) {
      console.log(
        `  [funding_correction_missing_target] registration ${issue.registrationNumber ?? "unknown"}`
      );
    }
  }

  const catalogueIssues = report.issues.filter((issue) =>
    [
      "missing_defence_seminar",
      "defence_title_mismatch",
      "production_title_mismatch",
      "production_panelist_slots_mismatch",
    ].includes(issue.code)
  );
  if (catalogueIssues.length > 0) {
    console.log("catalogue validation:");
    for (const issue of catalogueIssues) {
      console.log(`  [${issue.code}] seminar scope per message (no student PII)`);
      console.log(`    ${issue.message}`);
    }
  }

  if (report.blockingLinkedIdTitleConflicts.length > 0) {
    console.log(
      `blocking linked id/title conflicts (rows): ${report.blockingLinkedIdTitleConflicts.length}`
    );
  }
  if (report.planUniquenessCollisions.length > 0) {
    console.log(
      `plan uniqueness collisions (events): ${report.planUniquenessCollisions.length}`
    );
  }
  if (report.unresolvedPreferences.length > 0) {
    console.log(`unresolved preference rows: ${report.unresolvedPreferences.length}`);
  }
  if (report.ambiguousDefencePreferences.length > 0) {
    console.log(
      `ambiguous unlinked defence rows: ${report.ambiguousDefencePreferences.length}`
    );
  }
}

function printReport(report: ReturnType<typeof buildSeminarPreferenceReconciliationPlan>): void {
  console.log(JSON.stringify(report, null, 2));
  console.log("\n--- summary ---");
  console.log(`fingerprint: ${report.fingerprint}`);
  console.log(`confirmed students: ${report.confirmedStudentCount}`);
  console.log(`preference rows: ${report.existingPreferenceRows}`);
  console.log(
    `operations: updates=${report.proposedUpdates.length} inserts=${report.proposedInserts.length} deletes=${report.proposedDeletes.length}`
  );
  console.log(`funding corrections: ${report.fundingCorrectionOperations.length}`);
  console.log(`historical funding preserved: ${report.historicalFundingPreserved}`);
  console.log(`defence-linked preserved: ${report.defenceLinkedPreserved}`);
  console.log(`unresolved: ${report.unresolvedPreferences.length}`);
  console.log(`ambiguous defence: ${report.ambiguousDefencePreferences.length}`);
  console.log(
    `blocking linked id/title: ${report.blockingLinkedIdTitleConflicts.length}`
  );
  console.log(`plan uniqueness collisions: ${report.planUniquenessCollisions.length}`);
  console.log(`students >3 active (after): ${report.studentsExceedingThreeAfter}`);
  if (planHasBlockingIssues(report)) {
    printBlockingDiagnostics(report);
    console.log("status: BLOCKED");
  } else if (
    report.proposedUpdates.length +
      report.proposedInserts.length +
      report.proposedDeletes.length ===
    0
  ) {
    console.log("status: NO_CHANGES");
  } else {
    console.log("status: READY");
  }
}

async function loadDestinationSnapshot(
  prisma: PrismaClient
): Promise<ManifestDatabaseDestination> {
  const databaseUrl = process.env.DATABASE_URL!;
  await assertDatabaseDestination(prisma, databaseUrl, {});
  const rows = await prisma.$queryRaw<
    Array<{ current_database: string; server_port: number | null }>
  >`SELECT current_database(), inet_server_port() AS server_port`;
  const parsed = parseDatabaseUrlSafe(databaseUrl);
  return {
    hostname: parsed.hostname,
    port: parsed.port,
    database: rows[0]?.current_database ?? parsed.database,
    supabaseProjectRef: parsed.supabaseProjectRef,
    serverPort: rows[0]?.server_port ?? null,
  };
}

async function runDryRun(
  prisma: PrismaClient,
  eventId: string,
  destinationExpectation: DatabaseDestinationExpectation
): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL!;
  await assertDatabaseDestination(prisma, databaseUrl, destinationExpectation);

  await withReadOnlyReconciliationTransaction(prisma, async (tx) => {
    const seminars = await tx.seminar.findMany({
      where: { eventId },
      select: { id: true, title: true, panelistSlots: true },
      orderBy: { id: "asc" },
    });
    const preferences = await loadConfirmedStudentPreferences(
      tx as PrismaClient,
      eventId
    );
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId,
      seminars,
      preferences,
    });
    printReport(report);
    if (planHasBlockingIssues(report)) {
      process.exitCode = 2;
    }
  });
}

async function runApply(prisma: PrismaClient, args: ParsedArgs): Promise<void> {
  if (!args.backupConfirmed) {
    throw new Error("Apply requires --i-confirm-database-backup");
  }
  if (args.confirmEventId !== TARGET_EVENT_ID) {
    throw new Error("Apply requires --confirm-event-id evt-001");
  }
  if (args.eventId !== TARGET_EVENT_ID) {
    throw new Error(`--event-id must be ${TARGET_EVENT_ID}`);
  }
  if (!args.fingerprint) {
    throw new Error("Apply requires --fingerprint from the reviewed dry run");
  }
  if (!args.manifestOut) {
    throw new Error("Apply requires --manifest-out");
  }

  const databaseUrl = process.env.DATABASE_URL!;
  await assertDatabaseDestination(prisma, databaseUrl, args.destinationExpectation);

  const previewSeminars = await prisma.seminar.findMany({
    where: { eventId: args.eventId },
    select: { id: true, title: true, panelistSlots: true },
    orderBy: { id: "asc" },
  });
  const previewPreferences = await loadConfirmedStudentPreferences(prisma, args.eventId);
  const previewReport = buildSeminarPreferenceReconciliationPlan({
    eventId: args.eventId,
    seminars: previewSeminars,
    preferences: previewPreferences,
  });
  if (previewReport.fingerprint !== args.fingerprint) {
    throw new Error(
      `Fingerprint mismatch before apply: expected ${args.fingerprint}, got ${previewReport.fingerprint}`
    );
  }
  if (planHasBlockingIssues(previewReport)) {
    throw new Error("Plan has blocking issues; aborting apply");
  }

  const operations = [
    ...previewReport.proposedUpdates,
    ...previewReport.proposedInserts,
    ...previewReport.proposedDeletes,
  ];
  const destination = await loadDestinationSnapshot(prisma);

  const pendingManifest: ReconciliationManifest = {
    version: 1,
    eventId: args.eventId,
    fingerprint: previewReport.fingerprint,
    appliedAt: new Date().toISOString(),
    commitStatus: "pending",
    databaseDestination: destination,
    operations,
    beforeRows: previewReport.manifestBeforeRows,
    afterRows: previewReport.manifestAfterRows,
  };
  persistPendingManifest(args.manifestOut, pendingManifest);

  try {
    const committed = await withReconciliationTransaction(prisma, async (tx) => {
      await lockConfirmedStudentPreferenceRowsForEvent(tx as PrismaClient, args.eventId);

      const seminars = await tx.seminar.findMany({
        where: { eventId: args.eventId },
        select: { id: true, title: true, panelistSlots: true },
        orderBy: { id: "asc" },
      });
      const preferences = await loadConfirmedStudentPreferences(tx as PrismaClient, args.eventId);
      const report = buildSeminarPreferenceReconciliationPlan({
        eventId: args.eventId,
        seminars,
        preferences,
      });

      if (report.fingerprint !== args.fingerprint) {
        throw new Error(
          `Fingerprint mismatch inside transaction: expected ${args.fingerprint}, got ${report.fingerprint}`
        );
      }
      if (planHasBlockingIssues(report)) {
        throw new Error("Plan has blocking issues inside transaction; aborting apply");
      }

      const liveOperations = [
        ...report.proposedUpdates,
        ...report.proposedInserts,
        ...report.proposedDeletes,
      ];

      if (liveOperations.length > 0) {
        await applyReconciliationOperations(tx, liveOperations);
      }

      const postErrors = [
        ...validatePostApplyInMemory(report, seminars),
        ...(await validatePostApplyFromDatabase(
          tx as PrismaClient,
          args.eventId,
          report.manifestAfterRows
        )),
      ];
      if (postErrors.length > 0) {
        throw new Error(`Post-apply validation failed: ${postErrors.join("; ")}`);
      }

      return {
        operations: liveOperations,
        report,
      };
    });

    const finalManifest: ReconciliationManifest = {
      ...pendingManifest,
      commitStatus: "committed",
      appliedAt: new Date().toISOString(),
      operations: committed.operations,
      afterRows: committed.report.manifestAfterRows,
    };
    finalizeCommittedManifest(args.manifestOut, finalManifest);
    console.log(`Apply complete. Committed manifest written to ${args.manifestOut}`);
  } catch (error) {
    markManifestApplyFailed(
      args.manifestOut,
      error instanceof Error ? error.message : "apply failed"
    );
    throw error;
  }
}

async function runRollback(
  prisma: PrismaClient,
  manifestPath: string,
  destinationExpectation: DatabaseDestinationExpectation
): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL!;
  await assertDatabaseDestination(prisma, databaseUrl, destinationExpectation);
  const manifest = readManifestForRollback(manifestPath);

  if (manifest.eventId !== TARGET_EVENT_ID) {
    throw new Error(`Manifest event scope is ${manifest.eventId}, expected ${TARGET_EVENT_ID}`);
  }

  await withReconciliationTransaction(prisma, async (tx) => {
    await lockConfirmedStudentPreferenceRowsForEvent(tx as PrismaClient, manifest.eventId);
    await rollbackFromManifest(tx, manifest);
  });

  console.log(`Rollback complete for manifest ${manifestPath}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const prisma = createPrismaClient();
  try {
    if (args.mode === "dry_run") {
      await runDryRun(prisma, args.eventId, args.destinationExpectation);
    } else if (args.mode === "rollback") {
      if (!args.manifestPath) throw new Error("Rollback requires --manifest");
      await runRollback(prisma, args.manifestPath, args.destinationExpectation);
    } else {
      await runApply(prisma, args);
    }
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});