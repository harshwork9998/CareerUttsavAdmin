import { describe, expect, it } from "vitest";

import {
  assertExpectedDatabaseDestination,
  extractSupabaseProjectRef,
  parseDatabaseUrlSafe,
} from "@/lib/server/seminar-preference-reconciliation/database-destination";

const POOLER_REF_20 = "abcdefghijklmnopqrst";

describe("database destination parsing", () => {
  it("parses hostname, port and database without exposing secrets", () => {
    const parsed = parseDatabaseUrlSafe(
      "postgresql://postgres.secret@db.example.internal:6543/career_uttsav_prod"
    );
    expect(parsed.hostname).toBe("db.example.internal");
    expect(parsed.port).toBe("6543");
    expect(parsed.database).toBe("career_uttsav_prod");
    expect(parsed.supabaseProjectRef).toBeNull();
    expect(JSON.stringify(parsed)).not.toContain("secret");
  });

  it("extracts Supabase project ref from default postgres pooler username", () => {
    const url = new URL(
      `postgresql://postgres.${POOLER_REF_20}@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`
    );
    expect(extractSupabaseProjectRef(url)).toBe(POOLER_REF_20);
    expect(JSON.stringify(parseDatabaseUrlSafe(url.toString()))).not.toContain("notapassword");
  });

  it("extracts Supabase project ref from custom database role pooler username", () => {
    const url = new URL(
      `postgresql://career_uttsav_admin.${POOLER_REF_20}@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`
    );
    expect(extractSupabaseProjectRef(url)).toBe(POOLER_REF_20);
  });

  it("rejects pooler usernames whose project segment is not 20 lowercase alphanumerics", () => {
    const shortRef = new URL(
      "postgresql://postgres.abcdef123456@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
    );
    expect(extractSupabaseProjectRef(shortRef)).toBeNull();

    const upperRef = new URL(
      `postgresql://postgres.${"A".repeat(20)}@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`
    );
    expect(extractSupabaseProjectRef(upperRef)).toBeNull();

    const threeSegments = new URL(
      `postgresql://role.extra.${POOLER_REF_20}@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`
    );
    expect(extractSupabaseProjectRef(threeSegments)).toBeNull();
  });

  it("does not treat pooler-style usernames on non-Supabase hosts as project refs", () => {
    const url = new URL(
      "postgresql://postgres.lookslikearef@db.example.internal:5432/app_db"
    );
    expect(extractSupabaseProjectRef(url)).toBeNull();
    expect(parseDatabaseUrlSafe(url.toString()).supabaseProjectRef).toBeNull();
  });

  it("ignores pooler-style usernames on unrelated Supabase hostnames", () => {
    const url = new URL(
      `postgresql://postgres.${POOLER_REF_20}@studio.supabase.com:5432/postgres`
    );
    expect(extractSupabaseProjectRef(url)).toBeNull();
  });

  it("extracts Supabase project ref from direct db host without relying on username", () => {
    const url = new URL(
      "postgresql://postgres:cleartextpassword@db.zyxwvutsrqpo.supabase.co:5432/postgres"
    );
    expect(extractSupabaseProjectRef(url)).toBe("zyxwvutsrqpo");
    const parsed = parseDatabaseUrlSafe(url.toString());
    expect(parsed.supabaseProjectRef).toBe("zyxwvutsrqpo");
    expect(JSON.stringify(parsed)).not.toContain("cleartextpassword");
  });

  it("returns null project ref on Supabase pooler when username has no role.ref pair", () => {
    const url = new URL(
      "postgresql://postgres@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
    );
    expect(extractSupabaseProjectRef(url)).toBeNull();
  });

  it("rejects expected Supabase project ref mismatches", () => {
    const actual = {
      hostname: "aws-0-ap-south-1.pooler.supabase.com",
      port: "5432",
      database: "postgres",
      supabaseProjectRef: POOLER_REF_20,
    };
    expect(() =>
      assertExpectedDatabaseDestination(actual, {
        supabaseProjectRef: "00000000000000000000",
      })
    ).toThrow(/Supabase project mismatch/);
    expect(() =>
      assertExpectedDatabaseDestination(actual, {
        supabaseProjectRef: "00000000000000000001",
      })
    ).toThrow(/Supabase project mismatch/);

    expect(() =>
      assertExpectedDatabaseDestination(
        { ...actual, supabaseProjectRef: null },
        { supabaseProjectRef: POOLER_REF_20 }
      )
    ).toThrow(/none was detected/);
  });
});