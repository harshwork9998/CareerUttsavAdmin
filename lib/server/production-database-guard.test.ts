import { describe, expect, it } from "vitest";

import {
  assertCareerUttsavProductionDatabaseUrl,
  CAREER_UTTSAV_PRODUCTION_DATABASE_EXPECTATION,
} from "@/lib/server/production-database-guard";

const PROD_REF = "icskshnaphvzbzyfjjth";

function prodUrl(overrides?: { host?: string; db?: string; user?: string }): string {
  const host = overrides?.host ?? CAREER_UTTSAV_PRODUCTION_DATABASE_EXPECTATION.hostname;
  const db = overrides?.db ?? CAREER_UTTSAV_PRODUCTION_DATABASE_EXPECTATION.database;
  const user = overrides?.user ?? `postgres.${PROD_REF}`;
  return `postgresql://${user}:secret-not-logged@${host}:${CAREER_UTTSAV_PRODUCTION_DATABASE_EXPECTATION.port}/${db}`;
}

describe("assertCareerUttsavProductionDatabaseUrl", () => {
  it("accepts the verified pooled production URL shape without echoing secrets", () => {
    const parsed = assertCareerUttsavProductionDatabaseUrl(prodUrl());
    expect(parsed.hostname).toBe(CAREER_UTTSAV_PRODUCTION_DATABASE_EXPECTATION.hostname);
    expect(parsed.database).toBe("postgres");
    expect(JSON.stringify(parsed)).not.toContain("secret-not-logged");
  });

  it("rejects disposable and K2Fi database names", () => {
    expect(() =>
      assertCareerUttsavProductionDatabaseUrl(prodUrl({ db: "career_uttsav_batch1_test" }))
    ).toThrow(/disallowed/);
    expect(() => assertCareerUttsavProductionDatabaseUrl(prodUrl({ db: "k2fidata" }))).toThrow(
      /disallowed/
    );
  });

  it("rejects loopback hosts", () => {
    expect(() =>
      assertCareerUttsavProductionDatabaseUrl(
        `postgresql://postgres.${PROD_REF}:x@127.0.0.1:5432/postgres`
      )
    ).toThrow(/loopback/);
  });

  it("rejects wrong Supabase project fingerprint", () => {
    expect(() =>
      assertCareerUttsavProductionDatabaseUrl(
        prodUrl({ user: `postgres.${"a".repeat(20)}` })
      )
    ).toThrow(/fingerprint mismatch/);
  });
});