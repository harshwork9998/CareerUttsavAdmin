import { describe, expect, it } from "vitest";

import { normalizeTitleKey } from "@/lib/server/seminar-preference-reconciliation/aliases";
import {
  productionCatalogueTitleMatches,
  validateProductionSeminarCatalogue,
} from "@/lib/server/seminar-preference-reconciliation/catalogue";
import {
  productionEvt001SeminarMastersForTests,
  productionEvt001SeminarMastersWithStoredWhitespace,
  PRODUCTION_EVT001_SEMINAR_TITLES,
} from "@/lib/server/seminar-preference-reconciliation/production-seminar-catalogue-fixture";

describe("production seminar catalogue validation", () => {
  it("tolerates a single trailing space on verified production master titles", () => {
    const issues = validateProductionSeminarCatalogue(
      productionEvt001SeminarMastersWithStoredWhitespace()
    );
    expect(issues).toHaveLength(0);
  });

  it("rejects substantively different master titles", () => {
    const seminars = productionEvt001SeminarMastersForTests().map((row) =>
      row.id === "sem-2026-04"
        ? { ...row, title: "MANAGEMENT REIMAGINED - Different Wording" }
        : row
    );
    expect(
      validateProductionSeminarCatalogue(seminars).some(
        (issue) => issue.code === "production_title_mismatch"
      )
    ).toBe(true);
  });

  it("accepts the verified production sem-2026-10 master spelling and trailing space", () => {
    const expected = PRODUCTION_EVT001_SEMINAR_TITLES["sem-2026-10"]!;
    const storedProductionTitle = `${expected} `;
    expect(expected.startsWith("ENTERPRENEURSHIP")).toBe(true);
    expect(productionCatalogueTitleMatches(storedProductionTitle, expected)).toBe(true);
    expect(normalizeTitleKey(storedProductionTitle)).toBe(normalizeTitleKey(expected));
  });

  it("matches titles on trim and whitespace collapse only", () => {
    const expected = PRODUCTION_EVT001_SEMINAR_TITLES["sem-2026-04"]!;
    expect(productionCatalogueTitleMatches(`${expected} `, expected)).toBe(true);
    expect(productionCatalogueTitleMatches("  " + expected + "  ", expected)).toBe(true);
    expect(productionCatalogueTitleMatches("Not the same title", expected)).toBe(false);
  });
});