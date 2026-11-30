import type { RegistrationKind } from "@/types";

/** Management-approved legacy partner/ambassador pairs (retain all rows; cap at two per phone). */
export const APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS = {
  partner_registration: ["reg-15ji4y9nz", "reg-hivqvh5nz"],
  student_ambassador: ["reg-hurdxnjh2", "reg-q5zacukx5"],
} as const satisfies Record<
  "partner_registration" | "student_ambassador",
  readonly string[]
>;

const flatApprovedIds = new Set<string>([
  ...APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS.partner_registration,
  ...APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS.student_ambassador,
]);

export function isApprovedLegacyCategoryDuplicateRegistrationId(
  registrationId: string
): boolean {
  return flatApprovedIds.has(registrationId.trim());
}

export function legacyCategoryPhoneDuplicateGroupId(
  kind: RegistrationKind,
  eventId: string,
  phoneLast10: string
): string {
  return `legacy:${kind}:${eventId.trim()}:${phoneLast10.trim()}`;
}

export function approvedLegacyDuplicateKind(
  kind: string
): kind is keyof typeof APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS {
  return kind === "partner_registration" || kind === "student_ambassador";
}

/** Duplicate group is fully explained by the approved legacy id set for that category. */
export function isApprovedLegacyDuplicateIdSet(
  kind: RegistrationKind,
  registrationIds: readonly string[]
): boolean {
  if (!approvedLegacyDuplicateKind(kind)) return false;
  const approved =
    APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS[kind];
  if (registrationIds.length !== approved.length) return false;
  const seen = new Set(registrationIds);
  return approved.every((id) => seen.has(id));
}

/** Classify a duplicate phone group for preflight (ids only; no PII). */
export function classifyCategoryPhoneDuplicateGroup(
  category: string,
  registrationIds: readonly string[]
): "approved_legacy" | "unexpected" {
  if (category === "school") return "unexpected";
  if (
    (category === "partner_registration" ||
      category === "student_ambassador") &&
    isApprovedLegacyDuplicateIdSet(
      category as RegistrationKind,
      registrationIds
    )
  ) {
    return "approved_legacy";
  }
  return "unexpected";
}