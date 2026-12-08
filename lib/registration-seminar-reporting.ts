import {
  CAREER_UTTSAV_SEMINARS,
  canonicalizeSeminarTitle,
  HISTORICAL_FUNDING_SEMINAR_TITLE,
  isCurrentCareerUttsavSeminar,
  seminarTitlesMatch,
} from "@/features/dashboard/seminars";
import {
  getCareerUttsav2026SeminarById,
  HISTORICAL_FUNDING_FILTER_LABEL,
} from "@/lib/career-uttsav-2026-seminar-catalogue";
import { isStudentRegistration } from "@/lib/registration-kinds";
import {
  aliasKeysForLiteral,
  buildApprovedAliasMap,
} from "@/lib/server/seminar-preference-reconciliation/aliases";
import type { Registration } from "@/types";

const aliasMap = buildApprovedAliasMap();

function resolveSeminarReportingCategoriesInternal(
  storedTitle: string
): string[] {
  const trimmed = storedTitle.trim();
  if (!trimmed) return [];

  if (seminarTitlesMatch(trimmed, HISTORICAL_FUNDING_SEMINAR_TITLE)) {
    return [HISTORICAL_FUNDING_SEMINAR_TITLE];
  }

  if (isCurrentCareerUttsavSeminar(trimmed)) {
    return [canonicalizeSeminarTitle(trimmed)];
  }

  for (const key of aliasKeysForLiteral(trimmed)) {
    const seminarIds = aliasMap.get(key);
    if (!seminarIds?.length) continue;
    const categories = seminarIds
      .map((id) => getCareerUttsav2026SeminarById(id)?.preferenceTitle)
      .filter((title): title is string => Boolean(title));
    if (categories.length > 0) {
      return categories;
    }
  }

  return [];
}

/** @deprecated Prefer resolveSeminarReportingCategories — one-to-many legacy maps to every approved category. */
export function resolveSeminarReportingCategory(storedTitle: string): string | null {
  return resolveSeminarReportingCategoriesInternal(storedTitle)[0] ?? null;
}

/** Reporting buckets for filters and aggregates (one-to-many legacy includes each mapped category once). */
export function resolveSeminarReportingCategories(
  storedTitle: string
): string[] {
  return resolveSeminarReportingCategoriesInternal(storedTitle);
}

function eventHasFull2026SeminarProgramme(input: {
  eventTitles: readonly string[];
  eventSeminarIds?: readonly string[];
}): boolean {
  const ids = new Set((input.eventSeminarIds ?? []).map((id) => id.trim()));
  if (ids.size >= 14) {
    const programmeIds = CAREER_UTTSAV_SEMINARS.map(
      (_, index) => `sem-2026-${String(index + 1).padStart(2, "0")}`
    );
    if (programmeIds.every((id) => ids.has(id))) {
      return true;
    }
  }
  return CAREER_UTTSAV_SEMINARS.every((title) =>
    input.eventTitles.some(
      (eventTitle) =>
        eventTitle.trim() === title ||
        seminarTitlesMatch(eventTitle.trim(), title)
    )
  );
}

export function buildRegistrationSeminarFilterOptions(input: {
  registrationTitles?: readonly string[];
  eventTitles: readonly string[];
  eventSeminarIds?: readonly string[];
}): Array<{ label: string; value: string }> {
  void input.registrationTitles;

  const current = eventHasFull2026SeminarProgramme(input)
    ? [...CAREER_UTTSAV_SEMINARS]
    : CAREER_UTTSAV_SEMINARS.filter((title) =>
        input.eventTitles.some(
          (eventTitle) =>
            eventTitle.trim() === title ||
            seminarTitlesMatch(eventTitle.trim(), title)
        )
      );

  return [
    ...current.map((value) => ({ label: value, value })),
    {
      label: HISTORICAL_FUNDING_FILTER_LABEL,
      value: HISTORICAL_FUNDING_SEMINAR_TITLE,
    },
  ];
}

export function registrationInterestReportingCategories(
  registration: Registration
): string[] {
  if (!isStudentRegistration(registration)) return [];
  const categories = new Set<string>();
  for (const interest of registration.seminarInterests ?? []) {
    for (const category of resolveSeminarReportingCategories(interest)) {
      categories.add(category);
    }
  }
  return [...categories];
}

export function registrationMatchesSeminarFilters(
  registration: Registration,
  requiredFilters: string[]
): boolean {
  if (requiredFilters.length === 0) return true;
  const categories = new Set(registrationInterestReportingCategories(registration));
  return requiredFilters.every((filter) => categories.has(filter));
}