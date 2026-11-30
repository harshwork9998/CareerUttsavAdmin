import { describe, expect, it } from "vitest";

import {
  checkFileRegistrationCategoryPhoneDuplicate,
  findFileRegistrationByCategoryPhone,
} from "@/lib/registration-category-duplicates";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS } from "@/lib/registration-legacy-phone-duplicates";
import type {
  PartnerRegistrationEntry,
  SchoolRegistration,
  StudentAmbassadorRegistration,
} from "@/types";

describe("registration category phone duplicates (file mode)", () => {
  const school: SchoolRegistration = {
    id: "reg-school-1",
    kind: "school",
    registrationNumber: "CU-SCH-0001",
    eventId: CURRENT_EVENT_ID,
    eventTitle: "Event",
    status: "Confirmed",
    paymentStatus: "Waived",
    registeredAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    schoolContactName: "Contact",
    schoolName: "School A",
    schoolCity: "City",
    schoolContactNumber: "9876543210",
    schoolContactEmail: "school@example.com",
  };

  it("detects duplicate school mobile within the same event", () => {
    const dup = checkFileRegistrationCategoryPhoneDuplicate([school], {
      eventId: CURRENT_EVENT_ID,
      kind: "school",
      phone: "91 9876543210",
    });
    expect(dup.duplicate).toBe(true);
  });

  it("allows the same mobile in a different category", () => {
    const ambassador: StudentAmbassadorRegistration = {
      ...school,
      id: "reg-amb-1",
      kind: "student_ambassador",
      registrationNumber: "CU-AMB-0001",
      ambassadorName: "Amb",
      ambassadorClass: "10",
      ambassadorSchoolCollege: "College",
      ambassadorAge: 16,
      ambassadorPhone: "9876543210",
      ambassadorEmail: "amb@example.com",
    };
    expect(
      findFileRegistrationByCategoryPhone([ambassador], {
        eventId: CURRENT_EVENT_ID,
        kind: "school",
        phone: "9876543210",
      })
    ).toBeNull();
    expect(
      findFileRegistrationByCategoryPhone([school], {
        eventId: CURRENT_EVENT_ID,
        kind: "student_ambassador",
        phone: "9876543210",
      })
    ).toBeNull();
  });

  it("is independent across events", () => {
    expect(
      findFileRegistrationByCategoryPhone([school], {
        eventId: "other-event",
        kind: "school",
        phone: "9876543210",
      })
    ).toBeNull();
  });

  it("allows the approved legacy partner pair but blocks a third row", () => {
    const sharedPhone = "9123456789";
    const base = {
      kind: "partner_registration" as const,
      registrationNumber: "CU-PAR-0001",
      eventId: CURRENT_EVENT_ID,
      eventTitle: "Event",
      status: "Confirmed" as const,
      paymentStatus: "Waived" as const,
      registeredAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      partnerRegContactName: "Contact",
      partnerRegInstitutionName: "Inst",
      partnerRegCity: "City",
      partnerRegContactNumber: sharedPhone,
      partnerRegContactEmail: "p@example.com",
    };
    const pair: PartnerRegistrationEntry[] = [
      {
        ...base,
        id: APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS
          .partner_registration[0],
      },
      {
        ...base,
        id: APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS
          .partner_registration[1],
        registrationNumber: "CU-PAR-0002",
        partnerRegContactEmail: "p2@example.com",
      },
    ];
    expect(
      checkFileRegistrationCategoryPhoneDuplicate(pair, {
        eventId: CURRENT_EVENT_ID,
        kind: "partner_registration",
        phone: sharedPhone,
        excludeId: pair[0].id,
      }).duplicate
    ).toBe(false);
    expect(
      checkFileRegistrationCategoryPhoneDuplicate(pair, {
        eventId: CURRENT_EVENT_ID,
        kind: "partner_registration",
        phone: sharedPhone,
      }).duplicate
    ).toBe(true);
  });
});