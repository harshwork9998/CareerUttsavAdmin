import { citiesMatch, getEventCities } from "@/lib/event-cities";
import { resolveEventCity } from "@/lib/resolve-event-city";
import type { Event, Registration, StudentRegistration } from "@/types";

export const SEMINAR_ANALYTICS_UNKNOWN_CITY = "Unknown";

export function isBangaloreMetroCity(city: string): boolean {
  return citiesMatch(city, "Bangalore") || citiesMatch(city, "Bengaluru");
}

/** Event conduction cities for seminar modal tabs — one tab for Bangalore/Bengaluru. */
export function getSeminarAnalyticsEventCities(events: Event[]): string[] {
  const raw = getEventCities(events);
  const out: string[] = [];
  let metroLabel: string | null = null;
  for (const city of raw) {
    if (isBangaloreMetroCity(city)) {
      if (!metroLabel) metroLabel = city;
      continue;
    }
    out.push(city);
  }
  if (metroLabel) {
    out.unshift(metroLabel);
  }
  return out;
}

export function getSeminarAnalyticsCityTabs(events: Event[]): string[] {
  return [
    ...getSeminarAnalyticsEventCities(events),
    SEMINAR_ANALYTICS_UNKNOWN_CITY,
  ];
}

export function bucketSeminarAnalyticsConductionCity(
  registration: Registration,
  eventCityById: Map<string, string>,
  seminarCityTabs: readonly string[]
): string {
  const resolved = resolveEventCity(registration, eventCityById);
  if (!resolved?.trim()) {
    return SEMINAR_ANALYTICS_UNKNOWN_CITY;
  }
  for (const city of seminarCityTabs) {
    if (city === SEMINAR_ANALYTICS_UNKNOWN_CITY) continue;
    if (citiesMatch(city, resolved)) return city;
    if (isBangaloreMetroCity(city) && isBangaloreMetroCity(resolved)) return city;
  }
  return SEMINAR_ANALYTICS_UNKNOWN_CITY;
}

export function seminarAnalyticsCityTabsMatch(
  tab: string,
  bucket: string
): boolean {
  if (tab === SEMINAR_ANALYTICS_UNKNOWN_CITY) {
    return bucket === SEMINAR_ANALYTICS_UNKNOWN_CITY;
  }
  if (isBangaloreMetroCity(tab) && isBangaloreMetroCity(bucket)) {
    return true;
  }
  return citiesMatch(tab, bucket);
}

export function filterStudentsBySeminarAnalyticsCity(
  students: StudentRegistration[],
  events: Event[],
  cityTab: string | "all"
): StudentRegistration[] {
  const eventIds = new Set(events.map((event) => event.id));
  const eventCityById = new Map(events.map((event) => [event.id, event.city]));
  const tabs = getSeminarAnalyticsCityTabs(events);
  const scoped = students.filter((registration) =>
    eventIds.has(registration.eventId)
  );
  if (cityTab === "all") return scoped;
  return scoped.filter((registration) => {
    const bucket = bucketSeminarAnalyticsConductionCity(
      registration,
      eventCityById,
      tabs
    );
    return seminarAnalyticsCityTabsMatch(cityTab, bucket);
  });
}