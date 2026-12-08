import { describe, expect, it } from "vitest";

import {
  APPROVED_ALIAS_COUNT,
  APPROVED_FUNDING_CORRECTION_REGISTRATION_NUMBERS,
  buildApprovedAliasMap,
  DEFENCE_SEMINAR_ID,
  FUNDING_SEMINAR_TITLE,
  normalizeTitleKey,
  TARGET_EVENT_ID,
} from "@/lib/server/seminar-preference-reconciliation/aliases";
import {
  PRODUCTION_EVT001_SEMINAR_TITLES,
  PRODUCTION_UNLINKED_DEFENCE_PREFERENCE_TITLE,
  productionEvt001SeminarMastersForTests,
  productionEvt001SeminarMastersWithStoredWhitespace,
} from "@/lib/server/seminar-preference-reconciliation/production-seminar-catalogue-fixture";
import { fingerprintReconciliationPlan } from "@/lib/server/seminar-preference-reconciliation/fingerprint";
import {
  buildSeminarPreferenceReconciliationPlan,
  planHasBlockingIssues,
} from "@/lib/server/seminar-preference-reconciliation/plan";
import type {
  PreferenceInputRow,
  SeminarMasterRow,
} from "@/lib/server/seminar-preference-reconciliation/types";
import { assertNoOperationsWhenIdempotent } from "@/lib/server/seminar-preference-reconciliation/validate";

const CANONICAL_TITLES = PRODUCTION_EVT001_SEMINAR_TITLES;
const DEFENCE_TITLE = CANONICAL_TITLES[DEFENCE_SEMINAR_ID]!;

function seminarMasters(): SeminarMasterRow[] {
  return productionEvt001SeminarMastersForTests();
}

function studentReg(
  registrationNumber: string,
  overrides?: Partial<PreferenceInputRow["registration"]>
): PreferenceInputRow["registration"] {
  return {
    id: `reg-${registrationNumber}`,
    registrationNumber,
    eventId: TARGET_EVENT_ID,
    kind: "student",
    status: "Confirmed",
    source: "WEBSITE",
    ...overrides,
  };
}

function preference(input: {
  id: string;
  registrationNumber: string;
  seminarTitle: string;
  seminarId?: string | null;
  registration?: Partial<PreferenceInputRow["registration"]>;
}): PreferenceInputRow {
  return {
    id: input.id,
    registrationId: `reg-${input.registrationNumber}`,
    registrationNumber: input.registrationNumber,
    seminarTitle: input.seminarTitle,
    seminarId: input.seminarId ?? null,
    registration: studentReg(input.registrationNumber, input.registration),
  };
}

describe("seminar preference reconciliation plan", () => {
  it("exposes 36 approved alias keys", () => {
    expect(APPROVED_ALIAS_COUNT).toBe(36);
    const map = buildApprovedAliasMap();
    expect(map.get(normalizeTitleKey("Offbeat Careers"))).toEqual(["sem-2026-13"]);
    expect(map.get(normalizeTitleKey("New-age Engineering Careers"))).toEqual([
      "sem-2026-02",
      "sem-2026-12",
    ]);
  });

  it("resolves a legacy alias to the production title and seminar id", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: [
        preference({
          id: "rs-1",
          registrationNumber: "CU-BLR-2026-00001",
          seminarTitle: "Offbeat Careers",
        }),
      ],
    });
    expect(planHasBlockingIssues(report)).toBe(false);
    expect(report.proposedUpdates).toHaveLength(1);
    expect(report.proposedUpdates[0]).toMatchObject({
      type: "update",
      after: {
        seminarId: "sem-2026-13",
        seminarTitle: CANONICAL_TITLES["sem-2026-13"],
      },
    });
  });

  it("matches exact production seminar title when seminarId is null", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: [
        preference({
          id: "rs-2",
          registrationNumber: "CU-BLR-2026-00002",
          seminarTitle: CANONICAL_TITLES["sem-2026-07"],
        }),
      ],
    });
    const firstUpdate = report.proposedUpdates[0];
    expect(firstUpdate?.type).toBe("update");
    if (firstUpdate?.type === "update") {
      expect(firstUpdate.after.seminarId).toBe("sem-2026-07");
    }
  });

  it("expands one-to-many aliases and deduplicates seminar ids", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: [
        preference({
          id: "rs-3",
          registrationNumber: "CU-BLR-2026-00003",
          seminarTitle: "Careers in Management & Entrepreneurship",
        }),
      ],
    });
    const afterIds = report.manifestAfterRows
      .map((row) => row.seminarId)
      .filter(Boolean)
      .sort();
    expect(afterIds).toEqual(["sem-2026-04", "sem-2026-10"]);
  });

  it("preserves linked associations when already correct", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: [
        preference({
          id: "rs-4",
          registrationNumber: "CU-BLR-2026-00004",
          seminarTitle: CANONICAL_TITLES["sem-2026-01"],
          seminarId: "sem-2026-01",
        }),
      ],
    });
    expect(report.proposedUpdates).toHaveLength(0);
    expect(report.proposedDeletes).toHaveLength(0);
  });

  it("preserves historical funding rows with null seminarId", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: [
        preference({
          id: "rs-fund",
          registrationNumber: "CU-BLR-2026-00005",
          seminarTitle: FUNDING_SEMINAR_TITLE,
          seminarId: null,
        }),
      ],
    });
    expect(report.historicalFundingPreserved).toBe(1);
    expect(report.proposedUpdates).toHaveLength(0);
    expect(report.manifestAfterRows[0]?.seminarId).toBeNull();
  });

  it("preserves defence-linked rows", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: [
        preference({
          id: "rs-def",
          registrationNumber: "CU-BLR-2026-00006",
          seminarTitle: DEFENCE_TITLE,
          seminarId: DEFENCE_SEMINAR_ID,
        }),
      ],
    });
    expect(report.defenceLinkedPreserved).toBe(1);
    expect(report.proposedUpdates).toHaveLength(0);
  });

  it("applies the five approved funding corrections from unlinked defence titles", () => {
    for (const registrationNumber of APPROVED_FUNDING_CORRECTION_REGISTRATION_NUMBERS) {
      const report = buildSeminarPreferenceReconciliationPlan({
        eventId: TARGET_EVENT_ID,
        seminars: seminarMasters(),
        preferences: [
          preference({
            id: `rs-${registrationNumber}`,
            registrationNumber,
            seminarTitle: DEFENCE_TITLE,
            seminarId: null,
            registration: { source: "WHATSAPP" },
          }),
        ],
      });
      expect(report.fundingCorrectionOperations).toHaveLength(1);
      expect(report.fundingCorrectionOperations[0]).toMatchObject({
        after: { seminarTitle: FUNDING_SEMINAR_TITLE, seminarId: null },
      });
    }
  });

  it("generates funding corrections for the exact production unlinked Defence preference title", () => {
    const registrationNumber = APPROVED_FUNDING_CORRECTION_REGISTRATION_NUMBERS[0]!;
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: productionEvt001SeminarMastersWithStoredWhitespace(),
      preferences: [
        preference({
          id: "rs-prod-defence-pref",
          registrationNumber,
          seminarTitle: PRODUCTION_UNLINKED_DEFENCE_PREFERENCE_TITLE,
          seminarId: null,
          registration: { source: "WHATSAPP" },
        }),
      ],
    });
    expect(report.fundingCorrectionOperations).toHaveLength(1);
    expect(planHasBlockingIssues(report)).toBe(false);
  });

  it("blocks unexpected unlinked Defence preferences that match production title", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: productionEvt001SeminarMastersWithStoredWhitespace(),
      preferences: [
        preference({
          id: "rs-unapproved-unlinked-defence",
          registrationNumber: "CU-BLR-2026-00999",
          seminarTitle: PRODUCTION_UNLINKED_DEFENCE_PREFERENCE_TITLE,
          seminarId: null,
        }),
      ],
    });
    expect(report.fundingCorrectionOperations).toHaveLength(0);
    expect(report.ambiguousDefencePreferences).toHaveLength(1);
    expect(planHasBlockingIssues(report)).toBe(true);
  });

  it("flags unlinked defence preferences for operator review", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: [
        preference({
          id: "rs-amb",
          registrationNumber: "CU-BLR-2026-00999",
          seminarTitle: DEFENCE_TITLE,
          seminarId: null,
        }),
      ],
    });
    expect(report.ambiguousDefencePreferences).toHaveLength(1);
    expect(planHasBlockingIssues(report)).toBe(true);
  });

  it("does not truncate registrations with more than three seminars", () => {
    const titles = [
      "Offbeat Careers",
      "All about Overseas Education",
      "Medicine in the 21st century",
      "New-age Engineering Careers",
    ];
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: titles.map((seminarTitle, index) =>
        preference({
          id: `rs-many-${index}`,
          registrationNumber: "CU-BLR-2026-01000",
          seminarTitle,
        })
      ),
    });
    expect(report.studentsExceedingThreeAfter).toBeGreaterThanOrEqual(1);
    expect(report.manifestAfterRows.length).toBeGreaterThan(3);
  });

  it("ignores non-evt-001 registrations", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: [
        preference({
          id: "rs-other",
          registrationNumber: "CU-DEL-2026-00001",
          seminarTitle: "Offbeat Careers",
          registration: { eventId: "evt-002" },
        }),
      ],
    });
    expect(report.confirmedStudentCount).toBe(0);
    expect(report.proposedUpdates).toHaveLength(0);
  });

  it("is idempotent on already-reconciled rows", () => {
    const preferences = [
      preference({
        id: "rs-idem",
        registrationNumber: "CU-BLR-2026-01001",
        seminarTitle: CANONICAL_TITLES["sem-2026-13"],
        seminarId: "sem-2026-13",
      }),
    ];
    const first = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences,
    });
    const second = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: first.manifestAfterRows.map((row) => ({
        ...preference({
          id: row.id,
          registrationNumber: row.registrationNumber,
          seminarTitle: row.seminarTitle,
          seminarId: row.seminarId,
        }),
      })),
    });
    assertNoOperationsWhenIdempotent(first, second);
  });

  it("blocks apply when linked id/title conflicts are not corrected by the plan", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences: [
        preference({
          id: "rs-bad-link",
          registrationNumber: "CU-BLR-2026-01003",
          seminarTitle: "Wrong title for linked row",
          seminarId: "sem-2026-01",
        }),
      ],
    });
    expect(report.linkedIdTitleConflicts.length).toBeGreaterThan(0);
    expect(report.blockingLinkedIdTitleConflicts.length).toBeGreaterThan(0);
    expect(planHasBlockingIssues(report)).toBe(true);
  });

  it("accepts production catalogue masters with trailing spaces on titles", () => {
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: productionEvt001SeminarMastersWithStoredWhitespace(),
      preferences: [],
    });
    expect(
      report.issues.filter(
        (issue) =>
          issue.code === "production_title_mismatch" ||
          issue.code === "defence_title_mismatch"
      )
    ).toHaveLength(0);
  });

  it("aborts when the Defence master id/title does not match production", () => {
    const brokenMasters = seminarMasters().map((row) =>
      row.id === DEFENCE_SEMINAR_ID
        ? { ...row, title: "How to Fund Your Higher Education" }
        : row
    );
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: brokenMasters,
      preferences: [],
    });
    expect(planHasBlockingIssues(report)).toBe(true);
    expect(report.issues.some((issue) => issue.code === "defence_title_mismatch")).toBe(
      true
    );
  });

  it("produces a stable fingerprint", () => {
    const preferences = [
      preference({
        id: "rs-fp",
        registrationNumber: "CU-BLR-2026-01002",
        seminarTitle: "Liberated careers with liberal arts",
      }),
    ];
    const report = buildSeminarPreferenceReconciliationPlan({
      eventId: TARGET_EVENT_ID,
      seminars: seminarMasters(),
      preferences,
    });
    expect(report.fingerprint).toHaveLength(64);
    expect(report.fingerprint).toBe(
      fingerprintReconciliationPlan(TARGET_EVENT_ID, [
        ...report.proposedUpdates,
        ...report.proposedInserts,
        ...report.proposedDeletes,
      ])
    );
  });
});