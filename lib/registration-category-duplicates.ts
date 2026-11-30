import { isApprovedLegacyDuplicateIdSet } from "@/lib/registration-legacy-phone-duplicates";
import { normalizeRegistrationPhone } from "@/lib/registration-duplicates";
import type { Registration, RegistrationKind } from "@/types";

export const DUPLICATE_SCHOOL_REGISTRATION_MESSAGE =
  "A school registration already exists for this event with this mobile number.";

export const DUPLICATE_PARTNER_REGISTRATION_MESSAGE =
  "A partner registration already exists for this event with this mobile number.";

export const DUPLICATE_AMBASSADOR_REGISTRATION_MESSAGE =
  "A student ambassador registration already exists for this event with this mobile number.";

export function categoryPhoneLast10(
  kind: Exclude<RegistrationKind, "student">,
  phone: string | undefined
): string | null {
  const last10 = normalizeRegistrationPhone(phone);
  return last10.length >= 10 ? last10 : null;
}

export function duplicateMessageForKind(
  kind: RegistrationKind
): string | null {
  switch (kind) {
    case "school":
      return DUPLICATE_SCHOOL_REGISTRATION_MESSAGE;
    case "partner_registration":
      return DUPLICATE_PARTNER_REGISTRATION_MESSAGE;
    case "student_ambassador":
      return DUPLICATE_AMBASSADOR_REGISTRATION_MESSAGE;
    default:
      return null;
  }
}

export function registrationCategoryPhoneField(kind: RegistrationKind): {
  prismaField:
    | "phoneLast10"
    | "schoolContactPhoneLast10"
    | "partnerRegContactPhoneLast10"
    | "ambassadorPhoneLast10";
  readPhone: (registration: {
    phone?: string | null;
    schoolContactNumber?: string | null;
    partnerRegContactNumber?: string | null;
    ambassadorPhone?: string | null;
  }) => string | undefined;
} | null {
  switch (kind) {
    case "student":
      return {
        prismaField: "phoneLast10",
        readPhone: (r) => r.phone ?? undefined,
      };
    case "school":
      return {
        prismaField: "schoolContactPhoneLast10",
        readPhone: (r) => r.schoolContactNumber ?? undefined,
      };
    case "partner_registration":
      return {
        prismaField: "partnerRegContactPhoneLast10",
        readPhone: (r) => r.partnerRegContactNumber ?? undefined,
      };
    case "student_ambassador":
      return {
        prismaField: "ambassadorPhoneLast10",
        readPhone: (r) => r.ambassadorPhone ?? undefined,
      };
    default:
      return null;
  }
}

export function countFileRegistrationsByCategoryPhone(
  registrations: readonly Registration[],
  input: {
    eventId: string;
    kind: RegistrationKind;
    phone?: string;
    excludeId?: string;
  }
): number {
  const mapping = registrationCategoryPhoneField(input.kind);
  if (!mapping || input.kind === "student") return 0;

  const phoneLast10 = normalizeRegistrationPhone(input.phone);
  if (phoneLast10.length < 10) return 0;

  return registrations.filter((registration) => {
    if (registration.kind !== input.kind) return false;
    if (registration.eventId !== input.eventId) return false;
    if (input.excludeId && registration.id === input.excludeId) return false;
    const candidate = normalizeRegistrationPhone(mapping.readPhone(registration));
    return candidate === phoneLast10;
  }).length;
}

export function maxAllowedFileCategoryPhoneRows(
  registrations: readonly Registration[],
  input: {
    eventId: string;
    kind: RegistrationKind;
    phone?: string;
  }
): number {
  const mapping = registrationCategoryPhoneField(input.kind);
  if (!mapping || input.kind === "student") return 1;

  const phoneLast10 = normalizeRegistrationPhone(input.phone);
  if (phoneLast10.length < 10) return 1;

  const siblings = registrations.filter((registration) => {
    if (registration.kind !== input.kind) return false;
    if (registration.eventId !== input.eventId) return false;
    const candidate = normalizeRegistrationPhone(mapping.readPhone(registration));
    return candidate === phoneLast10;
  });

  if (
    isApprovedLegacyDuplicateIdSet(
      input.kind,
      siblings.map((row) => row.id)
    )
  ) {
    return 2;
  }
  return 1;
}

export function findFileRegistrationByCategoryPhone(
  registrations: readonly Registration[],
  input: {
    eventId: string;
    kind: RegistrationKind;
    phone?: string;
    excludeId?: string;
  }
): Registration | null {
  const mapping = registrationCategoryPhoneField(input.kind);
  if (!mapping || input.kind === "student") return null;

  const phoneLast10 = normalizeRegistrationPhone(input.phone);
  if (phoneLast10.length < 10) return null;

  const maxRows = maxAllowedFileCategoryPhoneRows(registrations, input);
  const count = countFileRegistrationsByCategoryPhone(registrations, input);
  if (count < maxRows) return null;

  for (const registration of registrations) {
    if (registration.kind !== input.kind) continue;
    if (registration.eventId !== input.eventId) continue;
    if (input.excludeId && registration.id === input.excludeId) continue;
    const candidate = normalizeRegistrationPhone(mapping.readPhone(registration));
    if (candidate === phoneLast10) return registration;
  }
  return null;
}

export function checkFileRegistrationCategoryPhoneDuplicate(
  registrations: readonly Registration[],
  input: {
    eventId: string;
    kind: RegistrationKind;
    phone?: string;
    excludeId?: string;
  }
): { duplicate: boolean; message: string | null } {
  if (input.kind === "student") {
    return { duplicate: false, message: null };
  }
  const message = duplicateMessageForKind(input.kind);
  const duplicate = Boolean(
    message &&
      findFileRegistrationByCategoryPhone(registrations, input)
  );
  return { duplicate, message: duplicate ? message : null };
}