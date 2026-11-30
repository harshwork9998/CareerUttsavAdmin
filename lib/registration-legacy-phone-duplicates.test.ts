import { describe, expect, it } from "vitest";

import {
  APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS,
  classifyCategoryPhoneDuplicateGroup,
  isApprovedLegacyDuplicateIdSet,
  isApprovedLegacyCategoryDuplicateRegistrationId,
} from "@/lib/registration-legacy-phone-duplicates";

describe("approved legacy category duplicate registrations", () => {
  it("recognises approved registration ids", () => {
    for (const id of APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS.partner_registration) {
      expect(isApprovedLegacyCategoryDuplicateRegistrationId(id)).toBe(true);
    }
    expect(isApprovedLegacyCategoryDuplicateRegistrationId("reg-other")).toBe(false);
  });

  it("accepts only the approved partner pair as a legacy duplicate set", () => {
    expect(
      isApprovedLegacyDuplicateIdSet(
        "partner_registration",
        APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS.partner_registration
      )
    ).toBe(true);
    expect(
      isApprovedLegacyDuplicateIdSet("partner_registration", [
        "reg-15ji4y9nz",
        "reg-extra",
      ])
    ).toBe(false);
    expect(
      isApprovedLegacyDuplicateIdSet("partner_registration", [
        "reg-15ji4y9nz",
      ])
    ).toBe(false);
  });

  it("classifies duplicate groups for preflight", () => {
    expect(
      classifyCategoryPhoneDuplicateGroup("partner_registration", [
        ...APPROVED_LEGACY_CATEGORY_DUPLICATE_REGISTRATION_IDS.partner_registration,
      ])
    ).toBe("approved_legacy");
    expect(
      classifyCategoryPhoneDuplicateGroup("school", ["reg-a", "reg-b"])
    ).toBe("unexpected");
    expect(
      classifyCategoryPhoneDuplicateGroup("partner_registration", [
        "reg-a",
        "reg-b",
        "reg-c",
      ])
    ).toBe("unexpected");
  });
});