import { registrationAttributionFromResolved } from "@/lib/lead-attribution/snapshot";
import { LEAD_ATTRIBUTION_PLACEMENTS } from "@/lib/lead-attribution/placements";
import type { RegistrationAttributionSnapshot } from "@/lib/lead-attribution/snapshot";
import {
  canonicalizeClassLabel,
  REGISTRATION_BOARD_OPTIONS,
  REGISTRATION_CLASS_OPTIONS,
  REGISTRATION_GENDER_OPTIONS,
  REGISTRATION_STREAM_OPTIONS,
} from "@/lib/registration-validation";
import { BULK_MSG } from "@/lib/bulk-registration/constants";

export type BulkBatchDefaults = {
  college: string;
  classLabel: string;
  interestedStream: string;
  board: string;
  gender: string;
  city: string;
  leadSource: string;
  leadSubSource: string;
};

export const EMPTY_BULK_DEFAULTS: BulkBatchDefaults = {
  college: "",
  classLabel: "",
  interestedStream: "",
  board: "",
  gender: "",
  city: "",
  leadSource: "",
  leadSubSource: "",
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function matchOption<T extends string>(value: string, options: readonly T[]): T | null {
  const found = options.find((option) => option.toLowerCase() === value.trim().toLowerCase());
  return found ?? null;
}

export function normalizeBulkDefaults(
  input: Partial<BulkBatchDefaults> | null | undefined
):
  | {
      ok: true;
      defaults: BulkBatchDefaults;
      attribution: RegistrationAttributionSnapshot | null;
    }
  | { ok: false; error: string } {
  const defaults: BulkBatchDefaults = {
    college: text(input?.college),
    classLabel: text(input?.classLabel),
    interestedStream: text(input?.interestedStream),
    board: text(input?.board),
    gender: text(input?.gender),
    city: text(input?.city),
    leadSource: text(input?.leadSource),
    leadSubSource: text(input?.leadSubSource),
  };

  if (defaults.college && defaults.college.length < 2) {
    return { ok: false, error: "School/College default must be at least 2 characters." };
  }
  if (defaults.classLabel) {
    const canonical = matchOption(
      canonicalizeClassLabel(defaults.classLabel),
      REGISTRATION_CLASS_OPTIONS
    );
    if (!canonical) return { ok: false, error: BULK_MSG.classInvalid };
    defaults.classLabel = canonical;
  }
  if (defaults.interestedStream) {
    const canonical = matchOption(defaults.interestedStream, REGISTRATION_STREAM_OPTIONS);
    if (!canonical) return { ok: false, error: BULK_MSG.streamInvalid };
    defaults.interestedStream = canonical;
  }
  if (defaults.board) {
    const canonical = matchOption(defaults.board, REGISTRATION_BOARD_OPTIONS);
    if (!canonical) return { ok: false, error: BULK_MSG.boardInvalid };
    defaults.board = canonical;
  }
  if (defaults.gender) {
    const canonical = matchOption(defaults.gender, REGISTRATION_GENDER_OPTIONS);
    if (!canonical) return { ok: false, error: BULK_MSG.genderInvalid };
    defaults.gender = canonical;
  }
  if (defaults.city && defaults.city.length < 2) {
    return { ok: false, error: BULK_MSG.cityInvalid };
  }

  const leadSource = defaults.leadSource;
  const leadSubSource = defaults.leadSubSource;
  if (!leadSource && !leadSubSource) {
    return { ok: true, defaults, attribution: null };
  }
  const placement = LEAD_ATTRIBUTION_PLACEMENTS.find(
    (row) =>
      row.isActive &&
      row.leadSource === leadSource &&
      row.leadSubSource === leadSubSource
  );
  if (!placement) {
    return {
      ok: false,
      error: "Lead source and sub-source are not a supported combination.",
    };
  }
  return {
    ok: true,
    defaults,
    attribution: registrationAttributionFromResolved({
      trackingCode: placement.trackingCode,
      leadSource: placement.leadSource,
      leadSubSource: placement.leadSubSource,
    }),
  };
}

export function applyBulkDefault(cell: string, fallback: string): string {
  const value = cell.trim();
  return value || fallback.trim();
}
