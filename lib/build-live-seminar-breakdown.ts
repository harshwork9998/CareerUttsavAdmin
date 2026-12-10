import { canonicalizeClassLabel } from "@/lib/registration-validation";
import {
  getSeminarAnalyticsCityTabs,
  seminarAnalyticsCityTabsMatch,
} from "@/lib/seminar-analytics-city";
import { filterStudentsForCanonicalSeminar } from "@/lib/seminar-reporting-membership";
import type { ChartDataPoint, Event, Registration, StudentRegistration } from "@/types";

export interface LiveSeminarCityBreakdown {
  city: string;
  total: number;
  byClass: ChartDataPoint[];
}

export interface LiveSeminarBreakdown {
  name: string;
  total: number;
  byCity: LiveSeminarCityBreakdown[];
}

export interface LiveSeminarCityProfile {
  name: string;
  city: string;
  total: number;
  byGender: ChartDataPoint[];
  byClass: ChartDataPoint[];
  byBoard: ChartDataPoint[];
  byStream: ChartDataPoint[];
}

const UNKNOWN_DEMOGRAPHIC = "Unknown";

function countByWithUnknown(
  registrations: StudentRegistration[],
  getter: (registration: StudentRegistration) => string | undefined
): ChartDataPoint[] {
  const map = new Map<string, number>();
  for (const registration of registrations) {
    const raw = getter(registration);
    const key = raw?.trim() ? raw.trim() : UNKNOWN_DEMOGRAPHIC;
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

function buildByClassWithUnknown(
  registrations: StudentRegistration[]
): ChartDataPoint[] {
  const map = new Map<string, number>();
  for (const registration of registrations) {
    const name =
      canonicalizeClassLabel(registration.classLabel)?.trim() ||
      UNKNOWN_DEMOGRAPHIC;
    map.set(name, (map.get(name) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => {
      const classNumber = (label: string) =>
        Number(label.match(/Class (\d+)/)?.[1] ?? 0);
      return classNumber(a.name) - classNumber(b.name);
    });
}

function filterCohort(
  registrations: Registration[],
  events: Event[],
  seminarName: string,
  cityTab?: string
): StudentRegistration[] {
  return filterStudentsForCanonicalSeminar(
    registrations,
    events,
    seminarName,
    cityTab
  );
}

export function buildLiveSeminarBreakdown(
  registrations: Registration[],
  events: Event[],
  seminarName: string
): LiveSeminarBreakdown {
  const cityTabs = getSeminarAnalyticsCityTabs(events);
  const allForSeminar = filterCohort(registrations, events, seminarName);

  const byCity = cityTabs.map((city) => {
    const filtered = filterCohort(registrations, events, seminarName, city);
    return {
      city,
      total: filtered.length,
      byClass: buildByClassWithUnknown(filtered),
    };
  });

  return {
    name: seminarName,
    total: allForSeminar.length,
    byCity,
  };
}

export function buildLiveSeminarCityProfile(
  registrations: Registration[],
  events: Event[],
  seminarName: string,
  city: string
): LiveSeminarCityProfile {
  const filtered = filterCohort(registrations, events, seminarName, city);

  return {
    name: seminarName,
    city,
    total: filtered.length,
    byGender: countByWithUnknown(filtered, (registration) =>
      registration.gender ? String(registration.gender) : undefined
    ),
    byClass: buildByClassWithUnknown(filtered),
    byBoard: countByWithUnknown(filtered, (registration) => registration.board),
    byStream: countByWithUnknown(
      filtered,
      (registration) => registration.interestedStream
    ),
  };
}

export { seminarAnalyticsCityTabsMatch };