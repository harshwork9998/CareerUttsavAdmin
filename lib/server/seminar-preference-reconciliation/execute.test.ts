import { describe, expect, it } from "vitest";

import { fingerprintReconciliationPlan } from "@/lib/server/seminar-preference-reconciliation/fingerprint";
import type { PlanOperation } from "@/lib/server/seminar-preference-reconciliation/types";

describe("seminar preference reconciliation fingerprint", () => {
  it("changes when operations change", () => {
    const base: PlanOperation[] = [
      {
        type: "update",
        rowId: "rs-1",
        registrationId: "reg-1",
        before: { seminarId: null, seminarTitle: "Offbeat Careers" },
        after: { seminarId: "sem-2026-13", seminarTitle: "Careers Beyond the Usual" },
        reason: "resolve_alias_or_exact_title",
      },
    ];
    const first = fingerprintReconciliationPlan("evt-001", base);
    const second = fingerprintReconciliationPlan("evt-001", [
      ...base,
      {
        type: "delete",
        rowId: "rs-2",
        registrationId: "reg-1",
        before: { seminarId: "sem-2026-04", seminarTitle: "Legacy" },
        reason: "redundant_after_resolution",
      },
    ]);
    expect(first).not.toBe(second);
  });
});