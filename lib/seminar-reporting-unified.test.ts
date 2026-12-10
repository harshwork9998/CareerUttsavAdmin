import { describe, expect, it } from "vitest";

import { CAREER_UTTSAV_SEMINARS } from "@/features/dashboard/seminars";
import { HISTORICAL_FUNDING_SEMINAR_TITLE } from "@/lib/career-uttsav-2026-seminar-catalogue";
import {
  buildLiveSeminarBreakdown,
  buildLiveSeminarCityProfile,
} from "@/lib/build-live-seminar-breakdown";
import {
  buildCurrentSeminarInterestItems,
  orderSeminarCatalogueRows,
} from "@/lib/current-event-seminars";
import {
  getSeminarAnalyticsCityTabs,
  SEMINAR_ANALYTICS_UNKNOWN_CITY,
} from "@/lib/seminar-analytics-city";
import { registrationMatchesAllSeminars } from "@/lib/registration-seminar-filters";
import {
  filterStudentsForCanonicalSeminar,
  registrationMatchesCanonicalSeminar,
} from "@/lib/seminar-reporting-membership";
import type { Event, StudentRegistration } from "@/types";

const EVENTS: Event[] = [
  {
    id: "evt-001",
    title: "Career Uttsav Bengaluru 2026",
    slug: "bengaluru-2026",
    description: "Test event",
    status: "Published",
    venue: "Venue",
    address: "Address",
    city: "Bangalore",
    state: "Karnataka",
    pincode: "560001",
    startDate: "2026-12-19",
    endDate: "2026-12-20",
    startTime: "09:00",
    endTime: "18:00",
    hallCount: 2,
    registrationDeadline: "2026-12-18T00:00:00.000Z",
    maxCapacity: 5000,
    registrationCount: 0,
    checkInCount: 0,
    isFeatured: true,
    tags: [],
    createdBy: "admin",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    seminars: [],
  },
  {
    id: "evt-002",
    title: "Career Uttsav Chennai 2026",
    slug: "chennai-2026",
    description: "Test event",
    status: "Published",
    venue: "Venue",
    address: "Address",
    city: "Chennai",
    state: "Tamil Nadu",
    pincode: "600001",
    startDate: "2026-12-19",
    endDate: "2026-12-20",
    startTime: "09:00",
    endTime: "18:00",
    hallCount: 1,
    registrationDeadline: "2026-12-18T00:00:00.000Z",
    maxCapacity: 3000,
    registrationCount: 0,
    checkInCount: 0,
    isFeatured: false,
    tags: [],
    createdBy: "admin",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    seminars: [],
  },
];

function student(
  id: string,
  seminarInterests: string[],
  overrides: Partial<StudentRegistration> = {}
): StudentRegistration {
  return {
    id,
    kind: "student",
    registrationNumber: `CU-BLR-2026-${id}`,
    eventId: "evt-001",
    eventTitle: "Career Uttsav Bengaluru 2026",
    status: "Confirmed",
    paymentStatus: "Waived",
    amount: 0,
    registeredAt: "2026-08-01T10:00:00.000Z",
    updatedAt: "2026-08-01T10:00:00.000Z",
    studentName: `Student ${id}`,
    email: `${id}@example.com`,
    phone: "9876543210",
    college: "School",
    classLabel: "Class 12 (II PUC)",
    interestedStream: "Science",
    board: "PUC",
    gender: "Female",
    city: "Bengaluru",
    state: "Karnataka",
    seminarInterests,
    ...overrides,
  };
}

describe("unified seminar reporting", () => {
  it("counts each student once per canonical seminar using approved aliases", () => {
    const registrations = [
      student("a", ["Do What You Love, Love What You Do"]),
      student("b", [CAREER_UTTSAV_SEMINARS[0]!]),
    ];
    const items = buildCurrentSeminarInterestItems(registrations, [
      ...CAREER_UTTSAV_SEMINARS,
    ]);
    expect(items.find((row) => row.name === CAREER_UTTSAV_SEMINARS[0])?.value).toBe(
      2
    );
  });

  it("maps one-to-many legacy titles to every applicable seminar once each", () => {
    const registrations = [
      student("mgmt", ["Careers in Management & Entrepreneurship"]),
    ];
    const items = buildCurrentSeminarInterestItems(registrations, [
      ...CAREER_UTTSAV_SEMINARS,
    ]);
    expect(items.find((row) => row.name === CAREER_UTTSAV_SEMINARS[3])?.value).toBe(
      1
    );
    expect(items.find((row) => row.name === CAREER_UTTSAV_SEMINARS[9])?.value).toBe(
      1
    );
  });

  it("does not double-count multiple preferences for the same canonical seminar", () => {
    const registrations = [
      student("dup", [
        "Do What You Love, Love What You Do",
        CAREER_UTTSAV_SEMINARS[0]!,
      ]),
    ];
    const items = buildCurrentSeminarInterestItems(registrations, [
      ...CAREER_UTTSAV_SEMINARS,
    ]);
    expect(items.find((row) => row.name === CAREER_UTTSAV_SEMINARS[0])?.value).toBe(
      1
    );
  });

  it("preserves historical Funding as a separate reporting category", () => {
    const registrations = [student("fund", [HISTORICAL_FUNDING_SEMINAR_TITLE])];
    expect(
      registrationMatchesCanonicalSeminar(
        registrations[0]!,
        HISTORICAL_FUNDING_SEMINAR_TITLE
      )
    ).toBe(true);
    const items = buildCurrentSeminarInterestItems(registrations, [
      ...CAREER_UTTSAV_SEMINARS,
    ]);
    expect(items.every((row) => row.value === 0)).toBe(true);
  });

  it("reconciles card rows, modal totals and city buckets", () => {
    const seminar = CAREER_UTTSAV_SEMINARS[0]!;
    const registrations = [
      student("legacy", ["Do What You Love, Love What You Do"]),
      student("current", [seminar]),
      student("unknown-city", [seminar], {
        eventTitle: "Unknown venue",
        eventId: "evt-001",
      }),
    ];
    const cardItems = orderSeminarCatalogueRows(
      buildCurrentSeminarInterestItems(registrations, [...CAREER_UTTSAV_SEMINARS]),
      [...CAREER_UTTSAV_SEMINARS]
    );
    const breakdown = buildLiveSeminarBreakdown(registrations, EVENTS, seminar);
    expect(cardItems.find((row) => row.name === seminar)?.value).toBe(3);
    expect(breakdown.total).toBe(3);
    const citySum = breakdown.byCity.reduce((sum, row) => sum + row.total, 0);
    expect(citySum).toBe(3);
  });

  it("normalises Bengaluru student residence with Bangalore event conduction city", () => {
    const seminar = CAREER_UTTSAV_SEMINARS[0]!;
    const registrations = [student("blr", [seminar])];
    const tabs = getSeminarAnalyticsCityTabs(EVENTS);
    expect(tabs).not.toContain("Bengaluru");
    const breakdown = buildLiveSeminarBreakdown(registrations, EVENTS, seminar);
    const bangaloreTab = tabs.find((tab) => tab !== SEMINAR_ANALYTICS_UNKNOWN_CITY)!;
    expect(
      breakdown.byCity.find((row) => row.city === bangaloreTab)?.total
    ).toBe(1);
  });

  it("places unresolved conduction cities in Unknown", () => {
    const seminar = CAREER_UTTSAV_SEMINARS[0]!;
    const eventsWithoutConductionCity = [{ ...EVENTS[0]!, city: "" }];
    const registrations = [
      student("no-city", [seminar], {
        eventTitle: "Future event without city hint",
      }),
    ];
    const breakdown = buildLiveSeminarBreakdown(
      registrations,
      eventsWithoutConductionCity,
      seminar
    );
    expect(
      breakdown.byCity.find((row) => row.city === SEMINAR_ANALYTICS_UNKNOWN_CITY)
        ?.total
    ).toBe(1);
  });

  it("includes Unknown demographic values in city profiles", () => {
    const seminar = CAREER_UTTSAV_SEMINARS[0]!;
    const registrations = [
      student("demo", [seminar], {
        board: "",
        interestedStream: undefined,
        gender: undefined,
        classLabel: "",
      }),
    ];
    const tabs = getSeminarAnalyticsCityTabs([EVENTS[0]!]);
    const city = tabs.find((tab) => tab !== SEMINAR_ANALYTICS_UNKNOWN_CITY)!;
    const profile = buildLiveSeminarCityProfile(
      registrations,
      [EVENTS[0]!],
      seminar,
      city
    );
    expect(profile.total).toBe(1);
    const genderSum = profile.byGender.reduce((s, row) => s + row.value, 0);
    const boardSum = profile.byBoard.reduce((s, row) => s + row.value, 0);
    expect(genderSum).toBe(1);
    expect(boardSum).toBe(1);
    expect(profile.byGender.some((row) => row.name === "Unknown")).toBe(true);
  });

  it("aligns registration filters with canonical membership", () => {
    const registration = student("filter", [
      "Careers in Management & Entrepreneurship",
    ]);
    expect(
      registrationMatchesAllSeminars(registration, [CAREER_UTTSAV_SEMINARS[3]!])
    ).toBe(true);
    expect(
      registrationMatchesAllSeminars(registration, [CAREER_UTTSAV_SEMINARS[9]!])
    ).toBe(true);
  });

  it("scopes seminar cohorts to selected events without relying on seminar ids", () => {
    const seminar = CAREER_UTTSAV_SEMINARS[0]!;
    const chennaiStudent = student("chn", [seminar], { eventId: "evt-002" });
    const bengaluruStudent = student("blr", [seminar]);
    const bengaluruEventScope = filterStudentsForCanonicalSeminar(
      [chennaiStudent, bengaluruStudent],
      [EVENTS[0]!],
      seminar
    );
    expect(bengaluruEventScope.map((row) => row.id)).toEqual(["blr"]);

    const consolidatedEventScope = filterStudentsForCanonicalSeminar(
      [chennaiStudent, bengaluruStudent],
      EVENTS,
      seminar
    );
    expect(consolidatedEventScope.map((row) => row.id).sort()).toEqual([
      "blr",
      "chn",
    ]);
  });

  it("avoids pre-canonical row inflation that misclassified legacy memberships", () => {
    const registrations = [
      student("row", ["Careers in Management & Entrepreneurship"]),
    ];
    const canonical = buildCurrentSeminarInterestItems(registrations, [
      ...CAREER_UTTSAV_SEMINARS,
    ]);
    expect(
      canonical.find((row) => row.name === CAREER_UTTSAV_SEMINARS[3])?.value
    ).toBe(1);
    expect(
      canonical.find((row) => row.name === CAREER_UTTSAV_SEMINARS[8])?.value
    ).toBe(0);
  });
});