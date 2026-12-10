import { isStudentRegistration } from "@/lib/registration-kinds";
import { registrationInterestReportingCategories } from "@/lib/registration-seminar-reporting";
import {
  bucketSeminarAnalyticsConductionCity,
  filterStudentsBySeminarAnalyticsCity,
  getSeminarAnalyticsCityTabs,
  seminarAnalyticsCityTabsMatch,
} from "@/lib/seminar-analytics-city";
import type { Event, Registration, StudentRegistration } from "@/types";

export function registrationMatchesCanonicalSeminar(
  registration: Registration,
  seminarTitle: string
): boolean {
  if (!isStudentRegistration(registration)) return false;
  return registrationInterestReportingCategories(registration).includes(
    seminarTitle
  );
}

export function filterStudentsForCanonicalSeminar(
  registrations: Registration[],
  events: Event[],
  seminarTitle: string,
  cityTab?: string
): StudentRegistration[] {
  const eventIds = new Set(events.map((event) => event.id));
  const eventCityById = new Map(events.map((event) => [event.id, event.city]));
  const tabs = getSeminarAnalyticsCityTabs(events);

  return registrations.filter((registration): registration is StudentRegistration => {
    if (!isStudentRegistration(registration)) return false;
    if (!eventIds.has(registration.eventId)) return false;
    if (!registrationMatchesCanonicalSeminar(registration, seminarTitle)) {
      return false;
    }
    if (!cityTab) return true;
    const bucket = bucketSeminarAnalyticsConductionCity(
      registration,
      eventCityById,
      tabs
    );
    return seminarAnalyticsCityTabsMatch(cityTab, bucket);
  });
}

/** Same student population as seminar cards when scoped to a dashboard city slice. */
export function filterStudentRegistrationsForSeminarDashboardScope(
  registrations: Registration[],
  events: Event[],
  city: string | "all"
): StudentRegistration[] {
  const students = registrations.filter(isStudentRegistration);
  return filterStudentsBySeminarAnalyticsCity(students, events, city);
}