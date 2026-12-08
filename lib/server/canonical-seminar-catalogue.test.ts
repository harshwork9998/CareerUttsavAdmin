import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  CAREER_INTEREST_CATEGORIES,
  CAREER_UTTSAV_SEMINARS,
  LEGACY_CAREER_UTTSAV_SEMINARS,
  aggregateByCareerInterest,
  canonicalizeSeminarTitle,
  isLegacyCareerUttsavSeminarTitle,
  seminarMatchKey,
  seminarTitlesMatch,
} from "@/features/dashboard/seminars";
import {
  CAREER_UTTSAV_2026_PREFERENCE_TITLES,
  CAREER_UTTSAV_2026_SEMINAR_CATALOGUE,
  HISTORICAL_FUNDING_SEMINAR_TITLE,
} from "@/lib/career-uttsav-2026-seminar-catalogue";
import { buildCurrentSeminarInterestItems } from "@/lib/current-event-seminars";
import { buildStudentRegistrationAnalytics } from "@/lib/build-dashboard-student-analytics";
import { mockEvents } from "@/lib/mock-data/events";
import {
  buildRegistrationSeminarFilterOptions,
  getRegistrationSeminarInterests,
} from "@/lib/registration-seminar-filters";
import {
  normalizeSeminarInterests,
  validateRegistrationCreate,
} from "@/lib/registration-validation";
import { CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS } from "@/lib/server/career-uttsav-2026-artwork-event-seminars";
import { PRODUCTION_EVT001_PANELIST_SLOTS } from "@/lib/server/seminar-preference-reconciliation/production-seminar-catalogue-fixture";
import type { StudentRegistration } from "@/types";

describe("canonical Career Uttsav seminars", () => {
  it("exposes exactly the approved 14 preference titles", () => {
    expect(CAREER_UTTSAV_SEMINARS).toHaveLength(14);
    expect([...CAREER_UTTSAV_SEMINARS]).toEqual([
      ...CAREER_UTTSAV_2026_PREFERENCE_TITLES,
    ]);
    expect(CAREER_UTTSAV_SEMINARS).not.toContain(HISTORICAL_FUNDING_SEMINAR_TITLE);
    expect(new Set(CAREER_UTTSAV_SEMINARS).size).toBe(14);
  });

  it("keeps the previous 20 titles as legacy data, not current choices", () => {
    expect(LEGACY_CAREER_UTTSAV_SEMINARS).toHaveLength(20);
    for (const title of LEGACY_CAREER_UTTSAV_SEMINARS) {
      expect(CAREER_UTTSAV_SEMINARS).not.toContain(title);
      expect(isLegacyCareerUttsavSeminarTitle(title)).toBe(true);
    }
  });

  it("does not fuzzy-map a legacy title onto a current title", () => {
    const currentKeys = CAREER_UTTSAV_SEMINARS.map(seminarMatchKey);
    for (const legacyTitle of LEGACY_CAREER_UTTSAV_SEMINARS) {
      expect(currentKeys).not.toContain(seminarMatchKey(legacyTitle));
      expect(canonicalizeSeminarTitle(legacyTitle)).toBe(legacyTitle);
      for (const currentTitle of CAREER_UTTSAV_SEMINARS) {
        expect(seminarTitlesMatch(legacyTitle, currentTitle)).toBe(false);
      }
    }
  });

  it("keeps funding historical and separate from defence", () => {
    expect(
      seminarTitlesMatch(
        HISTORICAL_FUNDING_SEMINAR_TITLE,
        CAREER_UTTSAV_SEMINARS[10]!
      )
    ).toBe(false);
  });

  it("persists a selected canonical title without rewriting it", () => {
    expect(normalizeSeminarInterests([CAREER_UTTSAV_SEMINARS[1]!])).toEqual([
      CAREER_UTTSAV_SEMINARS[1],
    ]);
    expect(normalizeSeminarInterests([LEGACY_CAREER_UTTSAV_SEMINARS[0]!])).toEqual([
      LEGACY_CAREER_UTTSAV_SEMINARS[0],
    ]);
  });
});

describe("current event seminar fixture", () => {
  it("uses preference titles and approved schedule metadata", () => {
    expect(
      CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS.map((seminar) => seminar.title)
    ).toEqual([...CAREER_UTTSAV_2026_PREFERENCE_TITLES]);
    expect(
      CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS.map((seminar) => ({
        id: seminar.id,
        date: seminar.date,
        startTime: seminar.startTime,
        endTime: seminar.endTime,
        hall: seminar.hall,
        panelistSlots: seminar.panelistSlots,
      }))
    ).toEqual(
      CAREER_UTTSAV_2026_SEMINAR_CATALOGUE.map((row) => ({
        id: row.id,
        date: row.date,
        startTime: row.startTime,
        endTime: row.endTime,
        hall: row.hall,
        panelistSlots: row.panelistSlots,
      }))
    );
    for (const row of CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS) {
      expect(row.panelistSlots).toBe(PRODUCTION_EVT001_PANELIST_SLOTS[row.id]);
    }
    expect(new Set(CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS.map((seminar) => seminar.id)).size).toBe(14);
  });

  it("gives manual registration the current event seminars", () => {
    const current = mockEvents.find((event) => event.id === "evt-001");
    expect(current?.seminars.map((seminar) => seminar.title)).toEqual([
      ...CAREER_UTTSAV_SEMINARS,
    ]);
  });
});

describe("one-to-many legacy seminar reporting", () => {
  it("counts a student once in each mapped category without double-counting within a category", () => {
    const oneToManyLegacy = "Careers in Management & Entrepreneurship";
    const management = CAREER_UTTSAV_SEMINARS[3]!;
    const entrepreneurship = CAREER_UTTSAV_SEMINARS[9]!;

    const registration: StudentRegistration = {
      id: "reg-one-to-many",
      kind: "student",
      registrationNumber: "CU-BLR-2026-00999",
      eventId: "evt-001",
      eventTitle: "Career Uttsav Bengaluru 2026",
      status: "Confirmed",
      paymentStatus: "Waived",
      amount: 0,
      registeredAt: "2026-08-23T10:00:00.000Z",
      updatedAt: "2026-08-23T10:00:00.000Z",
      studentName: "Legacy Student",
      email: "legacy@example.com",
      phone: "9876543210",
      college: "School",
      classLabel: "Class 10",
      interestedStream: "Science",
      board: "CBSE",
      gender: "Female",
      city: "Bangalore",
      state: "Karnataka",
      seminarInterests: [oneToManyLegacy, oneToManyLegacy],
    };

    const counts = buildCurrentSeminarInterestItems([registration], [
      ...CAREER_UTTSAV_SEMINARS,
    ]);
    expect(counts.find((row) => row.name === management)?.value).toBe(1);
    expect(counts.find((row) => row.name === entrepreneurship)?.value).toBe(1);
  });
});

describe("registration seminar filters", () => {
  it("includes 14 active seminars plus historical funding", () => {
    const options = buildRegistrationSeminarFilterOptions({
      registrationTitles: [],
      eventTitles: [...CAREER_UTTSAV_SEMINARS],
    });
    expect(options).toHaveLength(15);
    expect(options.slice(0, 14).map((row) => row.value)).toEqual([
      ...CAREER_UTTSAV_SEMINARS,
    ]);
    expect(options[14]?.value).toBe(HISTORICAL_FUNDING_SEMINAR_TITLE);
  });
});

describe("public website seminar id validation", () => {
  const event = mockEvents.find((item) => item.id === "evt-001");
  if (!event) throw new Error("evt-001 fixture missing");

  const baseStudent = {
    kind: "student" as const,
    eventId: "evt-001",
    studentName: "Test Student",
    email: "student@example.com",
    phone: "9876543210",
    college: "Test School",
    classLabel: "Class 10",
    interestedStream: "Science",
    board: "CBSE",
    gender: "Male" as const,
    city: "Bengaluru",
  };

  it("accepts matching seminarIds and seminarInterests", () => {
    const result = validateRegistrationCreate(
      {
        ...baseStudent,
        seminarInterests: [CAREER_UTTSAV_SEMINARS[0]!],
        seminarIds: ["sem-2026-01"],
      },
      [event]
    );
    expect(result.ok).toBe(true);
  });

  it("rejects conflicting seminarIds and titles", () => {
    const result = validateRegistrationCreate(
      {
        ...baseStudent,
        seminarInterests: [CAREER_UTTSAV_SEMINARS[1]!],
        seminarIds: ["sem-2026-01"],
      },
      [event]
    );
    expect(result.ok).toBe(false);
  });
});

describe("dashboard and historical seminar analytics", () => {
  it("builds current interest tracks from the 14 titles only", () => {
    const tracked = CAREER_INTEREST_CATEGORIES.flatMap((category) => [
      ...category.seminars,
    ]);
    expect(new Set(tracked)).toEqual(new Set(CAREER_UTTSAV_SEMINARS));
    for (const legacyTitle of LEGACY_CAREER_UTTSAV_SEMINARS) {
      expect(tracked).not.toContain(legacyTitle);
    }
  });

  it("does not crash or fold a historical title into a current bucket", () => {
    const legacyTitle = LEGACY_CAREER_UTTSAV_SEMINARS[0];
    const rows = aggregateByCareerInterest([
      { name: legacyTitle, value: 4 },
      { name: CAREER_UTTSAV_SEMINARS[1]!, value: 2 },
    ]);
    const tracked = rows.flatMap((row) => row.seminars);
    expect(tracked.map((seminar) => seminar.name)).not.toContain(legacyTitle);
    expect(tracked.find((seminar) => seminar.name === CAREER_UTTSAV_SEMINARS[1])?.value).toBe(2);
    expect(rows.reduce((sum, row) => sum + row.value, 0)).toBe(2);

    const registration: StudentRegistration = {
      id: "reg-legacy",
      kind: "student",
      registrationNumber: "CU-BLR-2026-00099",
      eventId: "evt-001",
      eventTitle: "Career Uttsav Bengaluru 2026",
      status: "Confirmed",
      paymentStatus: "Waived",
      amount: 0,
      registeredAt: "2026-08-23T10:00:00.000Z",
      updatedAt: "2026-08-23T10:00:00.000Z",
      studentName: "Historical Student",
      email: "historical@example.com",
      phone: "9876543210",
      college: "School",
      classLabel: "Class 10",
      interestedStream: "Science",
      board: "CBSE",
      gender: "Female",
      city: "Bangalore",
      state: "Karnataka",
      seminarInterests: [legacyTitle, CAREER_UTTSAV_SEMINARS[8]!],
    };

    const analytics = buildStudentRegistrationAnalytics(
      [registration],
      mockEvents,
      "all"
    );
    expect(analytics.bySeminar.map((row) => row.name)).toEqual(
      expect.arrayContaining([legacyTitle, CAREER_UTTSAV_SEMINARS[8]!])
    );
    expect(getRegistrationSeminarInterests(registration)).toEqual([
      legacyTitle,
      CAREER_UTTSAV_SEMINARS[8]!,
    ]);
  });
});

describe("website registration seminar chips", () => {
  const websitePath = join(process.cwd(), "../CareerUttsav2026/index.html");

  it("shows the canonical 14 and not the legacy 20", () => {
    expect(existsSync(websitePath)).toBe(true);
    const html = readFileSync(websitePath, "utf8");
    const titles = [
      ...html.matchAll(/class="reg-seminar-chip" data-value="([^"]+)"/g),
    ].map((match) => match[1]);
    expect(titles).toEqual(
      [...CAREER_UTTSAV_2026_PREFERENCE_TITLES].map((title) =>
        title.replace(/&/g, "&amp;")
      )
    );
    expect(titles).not.toContain(HISTORICAL_FUNDING_SEMINAR_TITLE);
    for (const legacyTitle of LEGACY_CAREER_UTTSAV_SEMINARS) {
      expect(titles).not.toContain(legacyTitle);
    }
  });
});

describe("partner demo seminar identity", () => {
  const partnerSeedPath = join(process.cwd(), "../CareerUttsavPartner/lib/seed-data.ts");

  it("keeps demo assignments on stable seminar ids", () => {
    expect(existsSync(partnerSeedPath)).toBe(true);
    const source = readFileSync(partnerSeedPath, "utf8");
    expect(source).toContain('id: "sem-001-a"');
    expect(source).toContain('seminarId: "sem-001-a"');
    expect(source).not.toContain("Real Careers with Artificial Intelligence");
  });
});