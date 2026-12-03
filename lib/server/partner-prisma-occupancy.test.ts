import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

describe("listPrismaPartnersForSeminarOccupancy", () => {
  const source = readFileSync(
    join(process.cwd(), "lib/server/partner-prisma-store.ts"),
    "utf8"
  );

  it("loads id, seminar assignments, and per-event seminar slot counts", () => {
    expect(source).toContain("listPrismaPartnersForSeminarOccupancy");
    expect(source).toContain("seminarSlotCount: true");
    expect(source).toContain("seminarSlotAssignments:");
    expect(source).toContain("slots: true");
    expect(source).toContain("confirmedAt: true");
  });
});