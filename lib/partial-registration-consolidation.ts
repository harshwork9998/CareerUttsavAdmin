import {
  ATTEMPT_SOURCE_LABELS,
  REGISTRATION_ATTEMPT_STATUS_LABELS,
  REGISTRATION_ATTEMPT_STEP_LABELS,
  type RegistrationAttemptRecord,
  type RegistrationAttemptStatus,
} from "@/lib/registration-attempt";
import { formatDateTime } from "@/lib/utils";

export type PartialDismissalRef = {
  eventId: string;
  phoneLast10: string;
  dismissedAt: string;
};

export type ConsolidatedPartialRegistration = {
  consolidationKey: string;
  eventId: string;
  phoneLast10: string;
  remarks: string;
  canonicalAttemptId: string;
  attemptIds: readonly string[];
  startedOn: string;
  passId: string;
  source: string;
  name: string;
  phone: string;
  email: string;
  classLabel: string;
  city: string;
  lastStep: string;
  lastActivity: string;
  status: string;
};

function displayOrDash(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : "—";
}

export function partialConsolidationKey(
  eventId: string,
  phoneLast10: string
): string {
  return `${eventId}:${phoneLast10}`;
}

function attemptStatusRank(status: RegistrationAttemptStatus): number {
  if (status === "IN_PROGRESS") return 2;
  if (status === "ABANDONED") return 1;
  return 0;
}

/** Pick the attempt whose fields should represent the consolidated partial row. */
export function pickCanonicalPartialAttempt(
  attempts: readonly RegistrationAttemptRecord[]
): RegistrationAttemptRecord | null {
  if (attempts.length === 0) return null;
  let best = attempts[0]!;
  for (const attempt of attempts.slice(1)) {
    const rankDiff =
      attemptStatusRank(attempt.status) - attemptStatusRank(best.status);
    if (rankDiff > 0) {
      best = attempt;
      continue;
    }
    if (rankDiff < 0) continue;
    const a = Date.parse(attempt.lastActivityAt);
    const b = Date.parse(best.lastActivityAt);
    if (Number.isFinite(a) && Number.isFinite(b) && a > b) {
      best = attempt;
    }
  }
  return best;
}

export function consolidatedPartialVisibleAfterDismissal(input: {
  attempts: readonly RegistrationAttemptRecord[];
  dismissedAt: string | null | undefined;
}): boolean {
  if (!input.dismissedAt?.trim()) return true;
  const dismissedMs = Date.parse(input.dismissedAt);
  if (!Number.isFinite(dismissedMs)) return true;
  return input.attempts.some((attempt) => {
    const startedMs = Date.parse(attempt.startedAt);
    return Number.isFinite(startedMs) && startedMs > dismissedMs;
  });
}

export function toConsolidatedPartialRegistration(input: {
  eventId: string;
  phoneLast10: string;
  attempts: readonly RegistrationAttemptRecord[];
  remarks?: string;
}): ConsolidatedPartialRegistration | null {
  const canonical = pickCanonicalPartialAttempt(input.attempts);
  if (!canonical) return null;

  const sources = new Set(input.attempts.map((row) => row.source));
  const sourceLabel =
    sources.size === 1
      ? ATTEMPT_SOURCE_LABELS[[...sources][0]!]
      : "Multiple";

  const statuses = new Set(input.attempts.map((row) => row.status));
  const statusLabel =
    statuses.has("IN_PROGRESS")
      ? REGISTRATION_ATTEMPT_STATUS_LABELS.IN_PROGRESS
      : REGISTRATION_ATTEMPT_STATUS_LABELS.ABANDONED;

  const earliestStart = input.attempts.reduce((min, row) => {
    const t = Date.parse(row.startedAt);
    return Number.isFinite(t) && t < min ? t : min;
  }, Number.POSITIVE_INFINITY);
  const startedOn =
    Number.isFinite(earliestStart) && earliestStart < Number.POSITIVE_INFINITY
      ? formatDateTime(new Date(earliestStart).toISOString())
      : formatDateTime(canonical.startedAt);

  return {
    consolidationKey: partialConsolidationKey(input.eventId, input.phoneLast10),
    eventId: input.eventId,
    phoneLast10: input.phoneLast10,
    remarks: input.remarks?.trim() ?? "",
    canonicalAttemptId: canonical.id,
    attemptIds: input.attempts.map((row) => row.id),
    startedOn,
    passId: "—",
    source: sourceLabel,
    name: displayOrDash(canonical.name),
    phone: displayOrDash(canonical.phone),
    email: displayOrDash(canonical.email),
    classLabel: displayOrDash(canonical.classLabel),
    city: displayOrDash(canonical.city),
    lastStep: REGISTRATION_ATTEMPT_STEP_LABELS[canonical.lastStep],
    lastActivity: formatDateTime(canonical.lastActivityAt),
    status: statusLabel,
  };
}

export function consolidatePartialRegistrationAttempts(input: {
  attempts: readonly RegistrationAttemptRecord[];
  completedStudentPhonesByEvent: ReadonlyMap<string, Set<string>>;
  dismissalsByKey: ReadonlyMap<string, string>;
  remarksByKey?: ReadonlyMap<string, string>;
}): ConsolidatedPartialRegistration[] {
  const byKey = new Map<
    string,
    { eventId: string; phoneLast10: string; attempts: RegistrationAttemptRecord[] }
  >();

  for (const attempt of input.attempts) {
    const phoneLast10 = attempt.phoneLast10?.trim() ?? "";
    if (phoneLast10.length < 10) continue;
    const completedForEvent =
      input.completedStudentPhonesByEvent.get(attempt.eventId);
    if (completedForEvent?.has(phoneLast10)) continue;

    const key = partialConsolidationKey(attempt.eventId, phoneLast10);
    const bucket = byKey.get(key) ?? {
      eventId: attempt.eventId,
      phoneLast10,
      attempts: [],
    };
    bucket.attempts.push(attempt);
    byKey.set(key, bucket);
  }

  const consolidated: ConsolidatedPartialRegistration[] = [];
  for (const bucket of byKey.values()) {
    const key = partialConsolidationKey(bucket.eventId, bucket.phoneLast10);
    const dismissedAt = input.dismissalsByKey.get(key);
    if (
      !consolidatedPartialVisibleAfterDismissal({
        attempts: bucket.attempts,
        dismissedAt,
      })
    ) {
      continue;
    }
    const row = toConsolidatedPartialRegistration({
      eventId: bucket.eventId,
      phoneLast10: bucket.phoneLast10,
      attempts: bucket.attempts,
      remarks: input.remarksByKey?.get(key),
    });
    if (row) consolidated.push(row);
  }

  consolidated.sort((left, right) => {
    const a = Date.parse(
      bucketLatestActivity(byKey.get(left.consolidationKey)?.attempts ?? [])
    );
    const b = Date.parse(
      bucketLatestActivity(byKey.get(right.consolidationKey)?.attempts ?? [])
    );
    return (Number.isFinite(b) ? b : 0) - (Number.isFinite(a) ? a : 0);
  });

  return consolidated;
}

function bucketLatestActivity(
  attempts: readonly RegistrationAttemptRecord[]
): string {
  let latest = "";
  let latestMs = 0;
  for (const attempt of attempts) {
    const ms = Date.parse(attempt.lastActivityAt);
    if (Number.isFinite(ms) && ms >= latestMs) {
      latestMs = ms;
      latest = attempt.lastActivityAt;
    }
  }
  return latest || attempts[0]?.lastActivityAt || "";
}

export function consolidatedPartialMatchesSearch(
  row: ConsolidatedPartialRegistration,
  query: string
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    row.name,
    row.phone,
    row.phoneLast10,
    row.email,
    row.classLabel,
    row.city,
    row.source,
    row.lastStep,
    row.status,
    row.remarks,
    row.consolidationKey,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

export function countConsolidatedPartials(
  rows: readonly ConsolidatedPartialRegistration[]
): number {
  return rows.length;
}

export function consolidatedPartialExportRow(
  row: ConsolidatedPartialRegistration
): string[] {
  return [
    row.startedOn,
    row.passId,
    row.source,
    row.name,
    row.phone,
    row.email,
    row.classLabel,
    row.city,
    row.lastStep,
    row.lastActivity,
    row.status,
    row.remarks,
  ];
}

export const CONSOLIDATED_PARTIAL_EXPORT_HEADERS = [
  "Started On",
  "Pass ID",
  "Source",
  "Name",
  "Contact Number",
  "Email",
  "Class",
  "City",
  "Last Step",
  "Last Activity",
  "Status",
  "Remarks",
] as const;