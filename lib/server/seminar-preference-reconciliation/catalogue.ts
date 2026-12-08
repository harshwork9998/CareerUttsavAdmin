import { DEFENCE_SEMINAR_ID, EXPECTED_SEMINAR_IDS, normalizeTitleKey } from "./aliases";
import {
  PRODUCTION_EVT001_PANELIST_SLOTS,
  PRODUCTION_EVT001_SEMINAR_TITLES,
} from "./production-seminar-catalogue-fixture";
import type { ReconciliationIssue, SeminarMasterRow } from "./types";

export type SeminarMasterWithCapacity = SeminarMasterRow & {
  panelistSlots: number | null;
};

/**
 * Production catalogue match: trim ends and collapse internal whitespace only.
 * Does not treat substantively different titles as equal.
 */
export function productionCatalogueTitleMatches(
  actualTitle: string,
  expectedTitle: string
): boolean {
  return normalizeTitleKey(actualTitle) === normalizeTitleKey(expectedTitle);
}

export function validateProductionSeminarCatalogue(
  seminars: SeminarMasterWithCapacity[]
): ReconciliationIssue[] {
  const issues: ReconciliationIssue[] = [];

  const defence = seminars.find((row) => row.id === DEFENCE_SEMINAR_ID);
  const expectedDefenceTitle = PRODUCTION_EVT001_SEMINAR_TITLES[DEFENCE_SEMINAR_ID];
  if (!defence) {
    issues.push({
      code: "missing_defence_seminar",
      message: `Missing verified Defence seminar master ${DEFENCE_SEMINAR_ID}`,
    });
  } else if (
    expectedDefenceTitle &&
    !productionCatalogueTitleMatches(defence.title, expectedDefenceTitle)
  ) {
    issues.push({
      code: "defence_title_mismatch",
      message: `${DEFENCE_SEMINAR_ID} title does not match verified production Defence master`,
    });
  }

  for (const expectedId of EXPECTED_SEMINAR_IDS) {
    const row = seminars.find((s) => s.id === expectedId);
    if (!row) continue;
    const expectedTitle = PRODUCTION_EVT001_SEMINAR_TITLES[expectedId];
    if (
      expectedTitle &&
      !productionCatalogueTitleMatches(row.title, expectedTitle)
    ) {
      issues.push({
        code: "production_title_mismatch",
        message: `Seminar ${expectedId} title does not match approved production catalogue`,
      });
    }
    const expectedSlots = PRODUCTION_EVT001_PANELIST_SLOTS[expectedId];
    if (row.panelistSlots !== expectedSlots) {
      issues.push({
        code: "production_panelist_slots_mismatch",
        message: `Seminar ${expectedId} panelistSlots expected ${String(expectedSlots)}, found ${String(row.panelistSlots)}`,
      });
    }
  }

  return issues;
}