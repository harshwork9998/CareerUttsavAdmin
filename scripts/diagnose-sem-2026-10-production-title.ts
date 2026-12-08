/**
 * Read-only comparison of production seminars.title for sem-2026-10 vs catalogue fixture.
 * Prints character-level diagnostics only (no credentials or PII).
 */
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { normalizeTitleKey } from "../lib/server/seminar-preference-reconciliation/aliases";
import { productionCatalogueTitleMatches } from "../lib/server/seminar-preference-reconciliation/catalogue";
import {
  PRODUCTION_EVT001_SEMINAR_TITLES,
} from "../lib/server/seminar-preference-reconciliation/production-seminar-catalogue-fixture";
import { parseDatabaseUrlSafe } from "../lib/server/seminar-preference-reconciliation/database-destination";

loadEnv({ path: path.join(process.cwd(), ".env.local") });

const SEMINAR_ID = "sem-2026-10";

function codePoints(value: string): number[] {
  return [...value].map((char) => char.codePointAt(0) ?? 0);
}

function firstDifferenceIndex(a: string, b: string): number | null {
  const max = Math.max(a.length, b.length);
  for (let index = 0; index < max; index += 1) {
    if (a[index] !== b[index]) {
      return index;
    }
  }
  return null;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error("DATABASE_URL is not configured.");
    process.exit(1);
  }

  const parsed = parseDatabaseUrlSafe(databaseUrl);
  console.log(
    JSON.stringify(
      {
        destination: {
          hostname: parsed.hostname,
          port: parsed.port,
          database: parsed.database,
          supabaseProjectRef: parsed.supabaseProjectRef,
        },
      },
      null,
      2
    )
  );

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  try {
    const row = await prisma.seminar.findUnique({
      where: { id: SEMINAR_ID },
      select: { id: true, title: true, panelistSlots: true, eventId: true },
    });

    if (!row) {
      console.log(JSON.stringify({ found: false, seminarId: SEMINAR_ID }, null, 2));
      return;
    }

    const expected = PRODUCTION_EVT001_SEMINAR_TITLES[SEMINAR_ID] ?? "";
  const actual = row.title;
  const trimmedActual = actual.trimEnd();
  const trimmedExpected = expected.trimEnd();

  const report = {
    seminarId: SEMINAR_ID,
    eventId: row.eventId,
    panelistSlots: row.panelistSlots,
    actualLength: actual.length,
    expectedLength: expected.length,
    actualTrimmedLength: trimmedActual.length,
    expectedTrimmedLength: trimmedExpected.length,
    actualTrailingSpaceCount: actual.length - trimmedActual.length,
    actualJson: JSON.stringify(actual),
    expectedJson: JSON.stringify(expected),
    actualCodePoints: codePoints(actual),
    expectedCodePoints: codePoints(expected),
    normalizedActual: normalizeTitleKey(actual),
    normalizedExpected: normalizeTitleKey(expected),
    normalizedEqual: normalizeTitleKey(actual) === normalizeTitleKey(expected),
    catalogueMatches: productionCatalogueTitleMatches(actual, expected),
    firstDifferenceVsExpected: firstDifferenceIndex(actual, expected),
    firstDifferenceVsTrimmedPair: firstDifferenceIndex(trimmedActual, trimmedExpected),
  };

    console.log(JSON.stringify(report, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

void main();