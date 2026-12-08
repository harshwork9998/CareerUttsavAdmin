import { createHash } from "node:crypto";

import type { PlanOperation } from "@/lib/server/seminar-preference-reconciliation/types";

function stableOperation(op: PlanOperation): Record<string, unknown> {
  if (op.type === "update") {
    return {
      type: op.type,
      rowId: op.rowId,
      registrationId: op.registrationId,
      after: op.after,
      reason: op.reason,
    };
  }
  if (op.type === "insert") {
    return {
      type: op.type,
      rowId: op.rowId,
      registrationId: op.registrationId,
      after: op.after,
      reason: op.reason,
    };
  }
  return {
    type: op.type,
    rowId: op.rowId,
    registrationId: op.registrationId,
    before: op.before,
    reason: op.reason,
  };
}

export function fingerprintReconciliationPlan(
  eventId: string,
  operations: PlanOperation[]
): string {
  const payload = {
    eventId,
    operations: [...operations]
      .map(stableOperation)
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  };
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}