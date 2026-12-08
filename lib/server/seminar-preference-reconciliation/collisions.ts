import { normalizeTitleKey } from "./aliases";
import type {
  PlanOperation,
  PreferenceRowSnapshot,
  ReconciliationIssue,
} from "./types";

type WorkingRow = {
  id: string;
  registrationId: string;
  seminarId: string | null;
  seminarTitle: string;
};

function cloneWorking(beforeRows: PreferenceRowSnapshot[]): Map<string, WorkingRow> {
  const map = new Map<string, WorkingRow>();
  for (const row of beforeRows) {
    map.set(row.id, {
      id: row.id,
      registrationId: row.registrationId,
      seminarId: row.seminarId,
      seminarTitle: row.seminarTitle,
    });
  }
  return map;
}

function rowsForRegistration(
  working: Map<string, WorkingRow>,
  registrationId: string
): WorkingRow[] {
  return [...working.values()].filter((row) => row.registrationId === registrationId);
}

function uniquenessIssuesForRegistration(
  rows: WorkingRow[],
  phase: string
): ReconciliationIssue[] {
  const issues: ReconciliationIssue[] = [];
  const titleCounts = new Map<string, string[]>();
  const seminarIdCounts = new Map<string, string[]>();

  for (const row of rows) {
    const titleKey = normalizeTitleKey(row.seminarTitle);
    const titleList = titleCounts.get(titleKey) ?? [];
    titleList.push(row.id);
    titleCounts.set(titleKey, titleList);

    if (row.seminarId) {
      const idList = seminarIdCounts.get(row.seminarId) ?? [];
      idList.push(row.id);
      seminarIdCounts.set(row.seminarId, idList);
    }
  }

  for (const [titleKey, ids] of titleCounts) {
    if (ids.length > 1) {
      issues.push({
        code: "duplicate_registration_seminar_title",
        message: `Duplicate (registrationId, seminarTitle) during ${phase}: "${titleKey}" on rows ${ids.join(", ")}`,
        registrationId: rows[0]?.registrationId,
      });
    }
  }

  for (const [seminarId, ids] of seminarIdCounts) {
    if (ids.length > 1) {
      issues.push({
        code: "duplicate_registration_seminar_id",
        message: `Duplicate (registrationId, seminarId) during ${phase}: ${seminarId} on rows ${ids.join(", ")}`,
        registrationId: rows[0]?.registrationId,
      });
    }
  }

  return issues;
}

function wouldViolateUniqueness(
  working: Map<string, WorkingRow>,
  registrationId: string,
  nextRow: WorkingRow,
  excludingRowId?: string
): ReconciliationIssue[] {
  const peerRows = rowsForRegistration(working, registrationId).filter(
    (row) => row.id !== excludingRowId
  );
  const simulated = [...peerRows, nextRow];
  return uniquenessIssuesForRegistration(simulated, "apply_step");
}

function applyDelete(working: Map<string, WorkingRow>, op: Extract<PlanOperation, { type: "delete" }>) {
  working.delete(op.rowId);
}

function applyUpdate(working: Map<string, WorkingRow>, op: Extract<PlanOperation, { type: "update" }>) {
  const current = working.get(op.rowId);
  if (!current) return;
  working.set(op.rowId, {
    ...current,
    seminarId: op.after.seminarId,
    seminarTitle: op.after.seminarTitle,
  });
}

function applyInsert(working: Map<string, WorkingRow>, op: Extract<PlanOperation, { type: "insert" }>) {
  working.set(op.rowId, {
    id: op.rowId,
    registrationId: op.registrationId,
    seminarId: op.after.seminarId,
    seminarTitle: op.after.seminarTitle,
  });
}

/** Deletes first, then updates (title-collision-safe), then inserts. */
export function orderOperationsForApply(operations: PlanOperation[]): PlanOperation[] {
  const deletes = operations.filter((op) => op.type === "delete");
  const updates = operations.filter((op) => op.type === "update");
  const inserts = operations.filter((op) => op.type === "insert");
  const orderedUpdates: PlanOperation[] = [];
  const pending = [...updates];

  while (pending.length > 0) {
    let progressed = false;
    for (let i = 0; i < pending.length; i += 1) {
      const op = pending[i]!;
      if (op.type !== "update") continue;
      const peers = pending.filter(
        (other) =>
          other.type === "update" &&
          other.registrationId === op.registrationId &&
          other.rowId !== op.rowId &&
          normalizeTitleKey(other.after.seminarTitle) ===
            normalizeTitleKey(op.after.seminarTitle)
      );
      if (peers.length === 0) {
        orderedUpdates.push(op);
        pending.splice(i, 1);
        progressed = true;
        break;
      }
    }
    if (!progressed) {
      orderedUpdates.push(...pending);
      break;
    }
  }

  return [...deletes, ...orderedUpdates, ...inserts];
}

export function detectPlanUniquenessCollisions(
  beforeRows: PreferenceRowSnapshot[],
  operations: PlanOperation[]
): ReconciliationIssue[] {
  const issues: ReconciliationIssue[] = [];
  const working = cloneWorking(beforeRows);
  const ordered = orderOperationsForApply(operations);
  const touchedRegistrations = new Set(operations.map((op) => op.registrationId));

  for (const registrationId of touchedRegistrations) {
    issues.push(
      ...uniquenessIssuesForRegistration(
        rowsForRegistration(working, registrationId),
        "plan_before_apply"
      )
    );
  }

  for (const op of ordered) {
    if (op.type === "delete") {
      applyDelete(working, op);
      continue;
    }
    if (op.type === "update") {
      const next: WorkingRow = {
        id: op.rowId,
        registrationId: op.registrationId,
        seminarId: op.after.seminarId,
        seminarTitle: op.after.seminarTitle,
      };
      issues.push(
        ...wouldViolateUniqueness(working, op.registrationId, next, op.rowId)
      );
      applyUpdate(working, op);
      continue;
    }
    const next: WorkingRow = {
      id: op.rowId,
      registrationId: op.registrationId,
      seminarId: op.after.seminarId,
      seminarTitle: op.after.seminarTitle,
    };
    issues.push(...wouldViolateUniqueness(working, op.registrationId, next));
    applyInsert(working, op);
  }

  for (const registrationId of touchedRegistrations) {
    issues.push(
      ...uniquenessIssuesForRegistration(
        rowsForRegistration(working, registrationId),
        "plan_after_apply"
      )
    );
  }

  return issues;
}

/** Every unexpected linked id/title conflict blocks apply; planner updates cannot waive it. */
export function blockingLinkedIdTitleConflicts(
  conflicts: ReconciliationIssue[]
): ReconciliationIssue[] {
  return [...conflicts];
}