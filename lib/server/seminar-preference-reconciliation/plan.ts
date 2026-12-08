import {
  APPROVED_FUNDING_CORRECTION_REGISTRATION_NUMBERS,
  buildApprovedAliasMap,
  DEFENCE_SEMINAR_ID,
  EXPECTED_DEFENCE_MASTER_TITLE,
  EXPECTED_SEMINAR_IDS,
  FUNDING_SEMINAR_TITLE,
  normalizeTitleKey,
  TARGET_EVENT_ID,
} from "@/lib/server/seminar-preference-reconciliation/aliases";
import { validateProductionSeminarCatalogue } from "@/lib/server/seminar-preference-reconciliation/catalogue";
import {
  blockingLinkedIdTitleConflicts,
  detectPlanUniquenessCollisions,
} from "@/lib/server/seminar-preference-reconciliation/collisions";
import { fingerprintReconciliationPlan } from "@/lib/server/seminar-preference-reconciliation/fingerprint";
import type {
  PlanOperation,
  PreferenceInputRow,
  PreferenceRowSnapshot,
  ReconciliationIssue,
  ReconciliationPlanReport,
  SeminarMasterRow,
} from "@/lib/server/seminar-preference-reconciliation/types";

export type BuildPlanInput = {
  eventId: string;
  seminars: SeminarMasterRow[];
  preferences: PreferenceInputRow[];
};

function isFundingTitle(title: string): boolean {
  return normalizeTitleKey(title) === normalizeTitleKey(FUNDING_SEMINAR_TITLE);
}

function isDefencePreferenceTitle(title: string, defenceMasterTitle: string | null): boolean {
  const preferenceKey = normalizeTitleKey(title);
  if (defenceMasterTitle && preferenceKey === normalizeTitleKey(defenceMasterTitle)) {
    return true;
  }
  return preferenceKey === normalizeTitleKey(EXPECTED_DEFENCE_MASTER_TITLE);
}

function isExemptLinkedIdTitleSemanticConflict(
  seminarId: string,
  seminarTitle: string,
  aliasMap: Map<string, string[]>
): boolean {
  if (isFundingTitle(seminarTitle)) return true;
  if (
    seminarId === DEFENCE_SEMINAR_ID &&
    isDefencePreferenceTitle(seminarTitle, EXPECTED_DEFENCE_MASTER_TITLE)
  ) {
    return true;
  }
  const aliasTargets = aliasMap.get(normalizeTitleKey(seminarTitle));
  return Boolean(aliasTargets?.includes(seminarId));
}

function resolveLegacyTitle(
  title: string,
  aliasMap: Map<string, string[]>,
  seminarTitleToId: Map<string, string>
): { kind: "targets"; ids: string[] } | { kind: "funding" } | { kind: "unresolved" } {
  if (isFundingTitle(title)) {
    return { kind: "funding" };
  }
  const key = normalizeTitleKey(title);
  const alias = aliasMap.get(key);
  if (alias?.length) {
    return { kind: "targets", ids: [...alias] };
  }
  const exactId = seminarTitleToId.get(key);
  if (exactId) {
    return { kind: "targets", ids: [exactId] };
  }
  return { kind: "unresolved" };
}

function activeSeminarIdCounts(
  rows: PreferenceRowSnapshot[],
  seminarIds: Set<string>
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of seminarIds) {
    counts[id] = 0;
  }
  for (const row of rows) {
    if (row.seminarId && seminarIds.has(row.seminarId)) {
      counts[row.seminarId] = (counts[row.seminarId] ?? 0) + 1;
    }
  }
  return counts;
}

function countStudentsExceedingThree(
  byRegistration: Map<string, PreferenceRowSnapshot[]>
): number {
  let count = 0;
  for (const rows of byRegistration.values()) {
    const activeIds = new Set(
      rows.map((r) => r.seminarId).filter((id): id is string => Boolean(id))
    );
    if (activeIds.size > 3) count += 1;
  }
  return count;
}

function syntheticRowId(registrationId: string, seminarId: string): string {
  return `rsem-recon-${registrationId}-${seminarId}`;
}

export function validatePreconditions(input: BuildPlanInput): ReconciliationIssue[] {
  const issues: ReconciliationIssue[] = [];
  if (input.eventId !== TARGET_EVENT_ID) {
    issues.push({
      code: "unexpected_event",
      message: `Event scope must be ${TARGET_EVENT_ID}, received ${input.eventId}`,
    });
  }
  if (input.seminars.length !== EXPECTED_SEMINAR_IDS.length) {
    issues.push({
      code: "seminar_count",
      message: `Expected ${EXPECTED_SEMINAR_IDS.length} seminar master rows, found ${input.seminars.length}`,
    });
  }
  const idSet = new Set(input.seminars.map((s) => s.id));
  for (const expected of EXPECTED_SEMINAR_IDS) {
    if (!idSet.has(expected)) {
      issues.push({
        code: "missing_seminar_id",
        message: `Missing seminar master id ${expected}`,
      });
    }
  }

  issues.push(
    ...validateProductionSeminarCatalogue(
      input.seminars.map((row) => ({
        id: row.id,
        title: row.title,
        panelistSlots: row.panelistSlots ?? null,
      }))
    )
  );

  return issues;
}

export function buildSeminarPreferenceReconciliationPlan(
  input: BuildPlanInput
): ReconciliationPlanReport {
  const issues: ReconciliationIssue[] = [...validatePreconditions(input)];
  const aliasMap = buildApprovedAliasMap();
  const seminarById = new Map(input.seminars.map((s) => [s.id, s]));
  const seminarTitleToId = new Map(
    input.seminars.map((s) => [normalizeTitleKey(s.title), s.id])
  );
  const validSeminarIds = new Set(input.seminars.map((s) => s.id));
  const defenceSeminar = seminarById.get(DEFENCE_SEMINAR_ID) ?? null;
  const defenceSeminarId = defenceSeminar ? DEFENCE_SEMINAR_ID : null;
  const defenceMasterTitle = defenceSeminar?.title ?? null;

  const confirmed = input.preferences.filter(
    (row) =>
      row.registration.eventId === input.eventId &&
      row.registration.kind === "student" &&
      row.registration.status === "Confirmed"
  );

  const byRegistration = new Map<string, PreferenceInputRow[]>();
  for (const row of confirmed) {
    const list = byRegistration.get(row.registrationId) ?? [];
    list.push(row);
    byRegistration.set(row.registrationId, list);
  }

  const confirmedStudentCount = byRegistration.size;
  const existingPreferenceRows = confirmed.length;

  let missingSeminarIdCount = 0;
  let invalidSeminarIdCount = 0;
  let resolvedAliasCount = 0;
  let exactTitleMatchCount = 0;
  let historicalFundingPreserved = 0;
  let defenceLinkedPreserved = 0;

  const linkedIdTitleConflicts: ReconciliationIssue[] = [];
  const unresolvedPreferences: ReconciliationIssue[] = [];
  const ambiguousDefencePreferences: ReconciliationIssue[] = [];

  const operations: PlanOperation[] = [];
  const fundingCorrectionOperations: PlanOperation[] = [];

  const beforeSnapshots: PreferenceRowSnapshot[] = confirmed.map((row) => ({
    id: row.id,
    registrationId: row.registrationId,
    registrationNumber: row.registrationNumber,
    seminarId: row.seminarId,
    seminarTitle: row.seminarTitle,
  }));

  const working = new Map<string, PreferenceRowSnapshot>();
  for (const snap of beforeSnapshots) {
    working.set(snap.id, { ...snap });
  }

  for (const row of confirmed) {
    if (!row.seminarId) missingSeminarIdCount += 1;
    else if (!validSeminarIds.has(row.seminarId)) invalidSeminarIdCount += 1;

    if (row.seminarId && validSeminarIds.has(row.seminarId)) {
      const master = seminarById.get(row.seminarId)!;
      if (
        normalizeTitleKey(row.seminarTitle) !== normalizeTitleKey(master.title) &&
        !isExemptLinkedIdTitleSemanticConflict(row.seminarId, row.seminarTitle, aliasMap)
      ) {
        linkedIdTitleConflicts.push({
          code: "linked_id_title_mismatch",
          message: `Row ${row.id} links ${row.seminarId} but title does not match master title`,
          registrationId: row.registrationId,
          registrationNumber: row.registrationNumber,
          preferenceRowId: row.id,
        });
      }
    }
  }

  const fundingCorrectionSet = new Set(
    APPROVED_FUNDING_CORRECTION_REGISTRATION_NUMBERS as readonly string[]
  );

  for (const [registrationId, rows] of byRegistration) {
    const registrationNumber = rows[0]!.registrationNumber;
    const registration = rows[0]!.registration;
    const frozenIds = new Set<string>();

    if (fundingCorrectionSet.has(registrationNumber)) {
      const defenceRows = rows.filter(
        (r) =>
          isDefencePreferenceTitle(r.seminarTitle, defenceMasterTitle) &&
          r.seminarId === null
      );
      if (defenceRows.length === 0) {
        const alreadyFunding = rows.some((r) => isFundingTitle(r.seminarTitle));
        if (!alreadyFunding) {
          issues.push({
            code: "funding_correction_missing_target",
            message: `Approved funding correction registration ${registrationNumber} has no unlinked defence preference`,
            registrationId,
            registrationNumber,
          });
        }
      } else {
        const regOk =
          registration.eventId === TARGET_EVENT_ID &&
          registration.kind === "student" &&
          registration.status === "Confirmed" &&
          registration.source === "WHATSAPP";
        if (!regOk) {
          issues.push({
            code: "funding_correction_registration_mismatch",
            message: `Registration ${registrationNumber} failed funding correction precondition checks`,
            registrationId,
            registrationNumber,
          });
        } else {
          for (const row of defenceRows) {
            if (isFundingTitle(row.seminarTitle)) continue;
            const op: PlanOperation = {
              type: "update",
              rowId: row.id,
              registrationId,
              before: {
                seminarId: row.seminarId,
                seminarTitle: row.seminarTitle,
              },
              after: { seminarId: null, seminarTitle: FUNDING_SEMINAR_TITLE },
              reason: "approved_funding_correction",
            };
            fundingCorrectionOperations.push(op);
            operations.push(op);
            working.set(row.id, {
              id: row.id,
              registrationId,
              registrationNumber,
              seminarId: null,
              seminarTitle: FUNDING_SEMINAR_TITLE,
            });
            frozenIds.add(row.id);
          }
        }
      }
    }

    for (const row of rows) {
      const current = working.get(row.id) ?? row;
      if (isFundingTitle(current.seminarTitle) && current.seminarId === null) {
        historicalFundingPreserved += 1;
        frozenIds.add(row.id);
        continue;
      }
      if (
        defenceSeminarId &&
        current.seminarId === defenceSeminarId
      ) {
        defenceLinkedPreserved += 1;
        frozenIds.add(row.id);
        continue;
      }
      if (
        isDefencePreferenceTitle(current.seminarTitle, defenceMasterTitle) &&
        current.seminarId === null &&
        !fundingCorrectionSet.has(registrationNumber)
      ) {
        ambiguousDefencePreferences.push({
          code: "ambiguous_defence_unlinked",
          message: `Unlinked defence-titled preference requires operator review`,
          registrationId,
          registrationNumber,
          preferenceRowId: row.id,
        });
        frozenIds.add(row.id);
      }
    }

    const desiredTargets = new Map<string, string>();
    const consumableRowIds: string[] = [];
    const unresolvedRowIds = new Set<string>();

    for (const row of rows) {
      if (frozenIds.has(row.id)) continue;
      const current = working.get(row.id)!;

      const resolved = resolveLegacyTitle(
        current.seminarTitle,
        aliasMap,
        seminarTitleToId
      );
      if (resolved.kind === "funding") {
        if (current.seminarId !== null) {
          issues.push({
            code: "funding_with_seminar_id",
            message: `Funding-titled row ${row.id} has seminarId set`,
            registrationId,
            registrationNumber,
            preferenceRowId: row.id,
          });
        }
        frozenIds.add(row.id);
        continue;
      }
      if (resolved.kind === "unresolved") {
        unresolvedPreferences.push({
          code: "unresolved_title",
          message: `No approved mapping for title "${current.seminarTitle}"`,
          registrationId,
          registrationNumber,
          preferenceRowId: row.id,
        });
        unresolvedRowIds.add(row.id);
        continue;
      }

      consumableRowIds.push(row.id);
      const key = normalizeTitleKey(current.seminarTitle);
      if (aliasMap.has(key)) resolvedAliasCount += 1;
      else if (seminarTitleToId.has(key)) exactTitleMatchCount += 1;

      for (const seminarId of resolved.ids) {
        const master = seminarById.get(seminarId);
        if (!master) continue;
        desiredTargets.set(seminarId, master.title);
      }
    }

    const desiredIds = [...desiredTargets.keys()];
    const assignedRowBySeminarId = new Map<string, string>();

    for (const rowId of consumableRowIds) {
      const current = working.get(rowId)!;
      if (current.seminarId && desiredTargets.has(current.seminarId)) {
        if (!assignedRowBySeminarId.has(current.seminarId)) {
          assignedRowBySeminarId.set(current.seminarId, rowId);
        }
      }
    }

    const usedRowIds = new Set<string>();

    function markUpdate(rowId: string, seminarId: string, productionTitle: string) {
      const before = working.get(rowId)!;
      if (before.seminarId === seminarId && before.seminarTitle === productionTitle) {
        usedRowIds.add(rowId);
        return;
      }
      operations.push({
        type: "update",
        rowId,
        registrationId,
        before: {
          seminarId: before.seminarId,
          seminarTitle: before.seminarTitle,
        },
        after: { seminarId, seminarTitle: productionTitle },
        reason: "resolve_alias_or_exact_title",
      });
      working.set(rowId, {
        ...before,
        seminarId,
        seminarTitle: productionTitle,
      });
      usedRowIds.add(rowId);
    }

    for (const seminarId of desiredIds) {
      const productionTitle = desiredTargets.get(seminarId)!;
      let rowId = assignedRowBySeminarId.get(seminarId);

      if (rowId) {
        markUpdate(rowId, seminarId, productionTitle);
        continue;
      }

      rowId = consumableRowIds.find(
        (id) => !usedRowIds.has(id) && !frozenIds.has(id)
      );

      if (rowId) {
        assignedRowBySeminarId.set(seminarId, rowId);
        markUpdate(rowId, seminarId, productionTitle);
        continue;
      }

      rowId = syntheticRowId(registrationId, seminarId);
      let suffix = 0;
      while (working.has(rowId)) {
        suffix += 1;
        rowId = `${syntheticRowId(registrationId, seminarId)}-${suffix}`;
      }
      operations.push({
        type: "insert",
        rowId,
        registrationId,
        after: { seminarId, seminarTitle: productionTitle },
        reason: "one_to_many_or_missing_row",
      });
      assignedRowBySeminarId.set(seminarId, rowId);
      usedRowIds.add(rowId);
      working.set(rowId, {
        id: rowId,
        registrationId,
        registrationNumber,
        seminarId,
        seminarTitle: productionTitle,
      });
    }

    const keepRowIds = new Set<string>([...frozenIds, ...unresolvedRowIds, ...usedRowIds]);

    for (const row of rows) {
      if (keepRowIds.has(row.id)) continue;
      if (!working.has(row.id)) continue;
      const current = working.get(row.id)!;
      operations.push({
        type: "delete",
        rowId: row.id,
        registrationId,
        before: {
          seminarId: current.seminarId,
          seminarTitle: current.seminarTitle,
        },
        reason: "redundant_after_resolution",
      });
      working.delete(row.id);
    }
  }

  const afterSnapshots = [...working.values()].sort((a, b) =>
    a.id.localeCompare(b.id)
  );

  const seminarIdUniverse = new Set(input.seminars.map((s) => s.id));
  const beforeCountsBySeminarId = activeSeminarIdCounts(beforeSnapshots, seminarIdUniverse);
  const afterCountsBySeminarId = activeSeminarIdCounts(afterSnapshots, seminarIdUniverse);

  const afterByReg = new Map<string, PreferenceRowSnapshot[]>();
  for (const row of afterSnapshots) {
    const list = afterByReg.get(row.registrationId) ?? [];
    list.push(row);
    afterByReg.set(row.registrationId, list);
  }

  let studentsWithoutPreferences = 0;
  for (const regId of byRegistration.keys()) {
  if ((afterByReg.get(regId) ?? []).length === 0) studentsWithoutPreferences += 1;
  }

  const beforeByReg = new Map<string, PreferenceRowSnapshot[]>();
  for (const row of beforeSnapshots) {
    const list = beforeByReg.get(row.registrationId) ?? [];
    list.push(row);
    beforeByReg.set(row.registrationId, list);
  }

  const studentsExceedingThreeBefore = countStudentsExceedingThree(beforeByReg);
  const studentsExceedingThreeAfter = countStudentsExceedingThree(afterByReg);

  const proposedUpdates = operations.filter((op) => op.type === "update");
  const proposedInserts = operations.filter((op) => op.type === "insert");
  const proposedDeletes = operations.filter((op) => op.type === "delete");

  const planUniquenessCollisions = detectPlanUniquenessCollisions(
    beforeSnapshots,
    operations
  );
  const blockingLinkedIdTitleConflictRows =
    blockingLinkedIdTitleConflicts(linkedIdTitleConflicts);

  if (planUniquenessCollisions.length > 0) {
    issues.push({
      code: "plan_uniqueness_collision",
      message: `${planUniquenessCollisions.length} uniqueness collision(s) in apply ordering`,
    });
  }
  if (blockingLinkedIdTitleConflictRows.length > 0) {
    issues.push({
      code: "blocking_linked_id_title_conflict",
      message: `${blockingLinkedIdTitleConflictRows.length} linked id/title conflict(s) are not corrected by the plan`,
    });
  }

  const fingerprint = fingerprintReconciliationPlan(input.eventId, operations);

  if (unresolvedPreferences.length > 0) {
    issues.push({
      code: "unresolved_titles_present",
      message: `${unresolvedPreferences.length} preference row(s) could not be resolved`,
    });
  }
  if (ambiguousDefencePreferences.length > 0) {
    issues.push({
      code: "ambiguous_defence_present",
      message: `${ambiguousDefencePreferences.length} unlinked defence preference(s) need operator review`,
    });
  }

  return {
    eventId: input.eventId,
    mode: "dry_run",
    confirmedStudentCount,
    existingPreferenceRows,
    missingSeminarIdCount,
    invalidSeminarIdCount,
    resolvedAliasCount,
    exactTitleMatchCount,
    proposedUpdates,
    proposedInserts,
    proposedDeletes,
    fundingCorrectionOperations,
    historicalFundingPreserved,
    defenceLinkedPreserved,
    linkedIdTitleConflicts,
    blockingLinkedIdTitleConflicts: blockingLinkedIdTitleConflictRows,
    planUniquenessCollisions,
    unresolvedPreferences,
    ambiguousDefencePreferences,
    beforeCountsBySeminarId,
    afterCountsBySeminarId,
    studentsWithoutPreferences,
    studentsExceedingThreeBefore,
    studentsExceedingThreeAfter,
    issues,
    fingerprint,
    manifestBeforeRows: beforeSnapshots,
    manifestAfterRows: afterSnapshots,
  };
}

export function planHasBlockingIssues(report: ReconciliationPlanReport): boolean {
  if (report.invalidSeminarIdCount > 0) return true;
  if (
    report.issues.some(
      (i) =>
        i.code === "seminar_count" ||
        i.code === "missing_seminar_id" ||
        i.code === "missing_defence_seminar" ||
        i.code === "defence_title_mismatch" ||
        i.code === "production_title_mismatch" ||
        i.code === "production_panelist_slots_mismatch" ||
        i.code === "plan_uniqueness_collision" ||
        i.code === "blocking_linked_id_title_conflict"
    )
  ) {
    return true;
  }
  if (report.blockingLinkedIdTitleConflicts.length > 0) return true;
  if (report.planUniquenessCollisions.length > 0) return true;
  if (report.unresolvedPreferences.length > 0) return true;
  if (report.ambiguousDefencePreferences.length > 0) return true;
  if (report.issues.some((i) => i.code === "funding_correction_missing_target")) return true;
  return false;
}

export function dedupeOperations(operations: PlanOperation[]): PlanOperation[] {
  const seen = new Set<string>();
  const out: PlanOperation[] = [];
  for (const op of operations) {
    const key = JSON.stringify(op);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(op);
  }
  return out;
}