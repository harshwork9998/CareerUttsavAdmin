import { describe, expect, it } from "vitest";

import {
  requireReadOnlyTransaction,
  requireRepeatableRead,
  sanitizeDiagnosticError,
} from "@/lib/server/coupons/coupon-release-preflight";

describe("coupon release preflight transaction guards", () => {
  it("accepts read-only on", () => {
    expect(() => requireReadOnlyTransaction([{ transaction_read_only: "on" }])).not.toThrow();
    expect(() => requireReadOnlyTransaction([{ transaction_read_only: "ON" }])).not.toThrow();
  });

  it("rejects non-read-only transactions", () => {
    expect(() => requireReadOnlyTransaction([{ transaction_read_only: "off" }])).toThrow(
      /READ ONLY/
    );
    expect(() => requireReadOnlyTransaction([])).toThrow(/READ ONLY/);
  });

  it("accepts repeatable read isolation", () => {
    expect(() =>
      requireRepeatableRead([{ transaction_isolation: "repeatable read" }])
    ).not.toThrow();
    expect(() =>
      requireRepeatableRead([{ transaction_isolation: "Repeatable Read" }])
    ).not.toThrow();
  });

  it("rejects other isolation levels", () => {
    expect(() => requireRepeatableRead([{ transaction_isolation: "read committed" }])).toThrow(
      /REPEATABLE READ/
    );
    expect(() => requireRepeatableRead([])).toThrow(/REPEATABLE READ/);
  });
});

describe("sanitizeDiagnosticError", () => {
  it("redacts postgres URLs and passwords", () => {
    const url =
      "postgresql://postgres.xK9mZq2pL7nR4vW8yT3@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres";
    const message = `connect failed ${url} err`;
    const sanitized = sanitizeDiagnosticError(new Error(message), url);
    expect(sanitized).not.toContain("xK9mZq2pL7nR4vW8yT3");
    expect(sanitized).not.toContain("postgresql://postgres.");
    expect(sanitized).toContain("postgresql://[redacted]");
  });
});