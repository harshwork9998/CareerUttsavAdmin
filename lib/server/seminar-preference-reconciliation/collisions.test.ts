import { describe, expect, it } from "vitest";

import {
  detectPlanUniquenessCollisions,
  orderOperationsForApply,
} from "@/lib/server/seminar-preference-reconciliation/collisions";
import type {
  PlanOperation,
  PreferenceRowSnapshot,
} from "@/lib/server/seminar-preference-reconciliation/types";

const CANONICAL_SEM_13_TITLE = "BEYOND THE USUAL - Exploring Offbeat Careers";

function snap(
  id: string,
  registrationId: string,
  seminarTitle: string,
  seminarId: string | null = null
): PreferenceRowSnapshot {
  return {
    id,
    registrationId,
    registrationNumber: "CU-BLR-2026-TEST",
    seminarId,
    seminarTitle,
  };
}

describe("plan uniqueness collision detection", () => {
  const beforeRows = [
    snap("rs-a", "reg-1", "Offbeat Careers"),
    snap("rs-b", "reg-1", CANONICAL_SEM_13_TITLE),
  ];

  const deleteRedundant: PlanOperation = {
    type: "delete",
    rowId: "rs-b",
    registrationId: "reg-1",
    before: { seminarId: null, seminarTitle: CANONICAL_SEM_13_TITLE },
    reason: "redundant_after_resolution",
  };

  const updateAlias: PlanOperation = {
    type: "update",
    rowId: "rs-a",
    registrationId: "reg-1",
    before: { seminarId: null, seminarTitle: "Offbeat Careers" },
    after: { seminarId: "sem-2026-13", seminarTitle: CANONICAL_SEM_13_TITLE },
    reason: "resolve_alias_or_exact_title",
  };

  it("reports no collisions when delete precedes conflicting update (safe deduplication)", () => {
    const operations = [deleteRedundant, updateAlias];
    expect(orderOperationsForApply(operations).map((op) => op.type)).toEqual([
      "delete",
      "update",
    ]);
    expect(detectPlanUniquenessCollisions(beforeRows, operations)).toHaveLength(0);
  });

  it("detects temporary title collision when update runs before redundant row is removed", () => {
    const collisions = detectPlanUniquenessCollisions(beforeRows, [updateAlias]);
    expect(collisions.some((issue) => issue.code === "duplicate_registration_seminar_title")).toBe(
      true
    );
    expect(collisions.some((issue) => issue.message.includes("apply_step"))).toBe(true);
  });

  it("detects final-state duplicate seminar ids when two rows keep the same linked id", () => {
    const operations: PlanOperation[] = [
      {
        type: "update",
        rowId: "rs-a",
        registrationId: "reg-1",
        before: { seminarId: null, seminarTitle: "Offbeat Careers" },
        after: { seminarId: "sem-2026-13", seminarTitle: CANONICAL_SEM_13_TITLE },
        reason: "resolve_alias_or_exact_title",
      },
      {
        type: "update",
        rowId: "rs-b",
        registrationId: "reg-1",
        before: { seminarId: null, seminarTitle: CANONICAL_SEM_13_TITLE },
        after: { seminarId: "sem-2026-13", seminarTitle: CANONICAL_SEM_13_TITLE },
        reason: "forced_duplicate_for_test",
      },
    ];
    const collisions = detectPlanUniquenessCollisions(beforeRows, operations);
    expect(
      collisions.some(
        (issue) =>
          issue.code === "duplicate_registration_seminar_id" &&
          issue.message.includes("plan_after_apply")
      )
    ).toBe(true);
    expect(
      collisions.some(
        (issue) =>
          issue.code === "duplicate_registration_seminar_title" &&
          issue.message.includes("plan_after_apply")
      )
    ).toBe(true);
  });
});