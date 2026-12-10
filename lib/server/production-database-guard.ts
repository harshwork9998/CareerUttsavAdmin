import { createHash } from "node:crypto";

import {
  assertExpectedDatabaseDestination,
  parseDatabaseUrlSafe,
  type ParsedDatabaseUrl,
} from "@/lib/server/seminar-preference-reconciliation/database-destination";

/** Approved Career Uttsav production PostgreSQL (pooled Supabase). */
export const CAREER_UTTSAV_PRODUCTION_DATABASE_EXPECTATION = {
  hostname: "aws-0-ap-southeast-1.pooler.supabase.com",
  port: "5432",
  database: "postgres",
  /** SHA-256 hex of the 20-character Supabase project ref (ref itself is not stored in repo). */
  supabaseProjectRefSha256:
    "488287d089b8845f8d22edf7bdc54adca80ef9589644aac0ea8e1d2dfb40d8ba",
} as const;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/** Disposable loopback databases and protected K2Fi names — must never be used for production ops. */
export const DISALLOWED_PRODUCTION_DATABASE_NAMES = new Set(
  [
    "career_uttsav_batch1_test",
    "career_uttsav_batch1_rollback_probe",
    "career_uttsav_coupon_migrate_replay",
    "k2fidata",
    "procurefinance_dev",
    "k2fi_po_resubmit_integration_test",
    "k2fi_supplement_phase1_test",
    "payment_portal_test",
  ].map((name) => name.toLowerCase())
);

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function isSupabaseProductionHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host.endsWith(".pooler.supabase.com")) return true;
  if (/^db\.[a-z0-9]+\.supabase\.co$/i.test(host)) return true;
  return false;
}

/**
 * Parse and validate Career Uttsav production DATABASE_URL (no credentials in return value or errors).
 */
export function assertCareerUttsavProductionDatabaseUrl(connectionString: string): ParsedDatabaseUrl {
  if (!connectionString?.trim()) {
    throw new Error("DATABASE_URL is empty");
  }
  const parsed = parseDatabaseUrlSafe(connectionString);
  const host = parsed.hostname.toLowerCase();
  if (LOOPBACK_HOSTS.has(host)) {
    throw new Error("Refusing loopback database host for production operation");
  }
  if (DISALLOWED_PRODUCTION_DATABASE_NAMES.has(parsed.database.toLowerCase())) {
    throw new Error(`Refusing disallowed database name for production operation`);
  }
  if (!isSupabaseProductionHost(host)) {
    throw new Error("Refusing non-Supabase production database host");
  }
  assertExpectedDatabaseDestination(parsed, {
    hostname: CAREER_UTTSAV_PRODUCTION_DATABASE_EXPECTATION.hostname,
    port: CAREER_UTTSAV_PRODUCTION_DATABASE_EXPECTATION.port,
    database: CAREER_UTTSAV_PRODUCTION_DATABASE_EXPECTATION.database,
  });
  if (!parsed.supabaseProjectRef) {
    throw new Error("Expected Supabase project identity in DATABASE_URL but none was detected");
  }
  const fingerprint = sha256Hex(parsed.supabaseProjectRef);
  if (fingerprint !== CAREER_UTTSAV_PRODUCTION_DATABASE_EXPECTATION.supabaseProjectRefSha256) {
    throw new Error("Supabase project fingerprint mismatch for Career Uttsav production");
  }
  return parsed;
}