import { isValidIndianMobile } from "@/lib/indian-mobile";

export const REPRESENTATIVE_ROLE_OPTIONS = [
  "Leadership / Management",
  "Admissions / Marketing",
  "Speaker / Expert",
  "Support Staff (Driver, Office Assistant, etc.)",
  "Interns / Volunteers",
] as const;

const ROLE_SET = new Set<string>(REPRESENTATIVE_ROLE_OPTIONS);
const LEGACY_REPRESENTATIVE_ROLES = new Set(["Speaker"]);

export const REPRESENTATIVE_ROW_ERROR =
  "Enter a name, designation, and valid 10-digit mobile number for each representative";

export const REPRESENTATIVE_MAX_ERROR =
  "You cannot submit more representatives than the allocated maximum.";

export const INVALID_REPRESENTATIVE_ROLE_MESSAGE =
  "Select a valid Representative Role from the list.";

export function isAllowedRepresentativeRole(value: string | undefined | null): boolean {
  const trimmed = String(value ?? "").trim();
  return ROLE_SET.has(trimmed) || LEGACY_REPRESENTATIVE_ROLES.has(trimmed);
}

export function collectRepresentativeSubmission(
  rows: Array<{ name?: string; designation?: string; phone?: string }>,
  allocation: number
):
  | {
      ok: true;
      representatives: { name: string; designation: string; phone: string }[];
    }
  | { ok: false; error: string } {
  const maximum = Number.isInteger(allocation) && allocation > 0 ? allocation : 0;
  const representatives: { name: string; designation: string; phone: string }[] = [];
  for (const row of rows) {
    const name = String(row.name ?? "").trim();
    const designation = String(row.designation ?? "").trim();
    const phone = String(row.phone ?? "").trim();
    if (!name && !designation && !phone) continue;
    if (!name || !designation || !isValidIndianMobile(phone)) {
      return { ok: false, error: REPRESENTATIVE_ROW_ERROR };
    }
    if (!isAllowedRepresentativeRole(designation)) {
      return { ok: false, error: INVALID_REPRESENTATIVE_ROLE_MESSAGE };
    }
    representatives.push({ name, designation, phone });
  }
  if (representatives.length > maximum) {
    return { ok: false, error: REPRESENTATIVE_MAX_ERROR };
  }
  return { ok: true, representatives };
}
