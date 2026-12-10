import { seminarMatchKey } from "@/features/dashboard/seminars";
import { isStudentRegistration } from "@/lib/registration-kinds";
import {
  buildRegistrationSeminarFilterOptions,
  registrationInterestReportingCategories,
  registrationMatchesSeminarFilters,
  resolveSeminarReportingCategory,
} from "@/lib/registration-seminar-reporting";
import { registrationMatchesCanonicalSeminar } from "@/lib/seminar-reporting-membership";
import type { Registration } from "@/types";

export {
  buildRegistrationSeminarFilterOptions,
  registrationInterestReportingCategories,
  registrationMatchesSeminarFilters,
  registrationMatchesCanonicalSeminar,
  resolveSeminarReportingCategory,
};

/** Explicit seminar titles stored on a registration (never invented). */
export function getRegistrationSeminarInterests(
  registration: Registration
): string[] {
  if (!isStudentRegistration(registration)) return [];
  return (registration.seminarInterests ?? [])
    .map((title) => title.trim())
    .filter(Boolean);
}

/** True when the student matches every selected reporting filter (14 active + Funding historical). */
export function registrationMatchesAllSeminars(
  registration: Registration,
  requiredSeminars: string[]
): boolean {
  return registrationMatchesSeminarFilters(registration, requiredSeminars);
}

export function slugifySeminarFilters(seminars: string[]): string {
  const slug = seminars
    .map((title) =>
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 24)
    )
    .filter(Boolean)
    .join("-and-");
  return slug || "filtered";
}

export { seminarMatchKey };