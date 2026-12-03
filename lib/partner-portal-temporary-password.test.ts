import { describe, expect, it } from "vitest";

import {
  PARTNER_PORTAL_TEMP_PASSWORD_MIN_LENGTH,
  validatePartnerPortalTemporaryPassword,
} from "@/lib/partner-portal-temporary-password";

describe("validatePartnerPortalTemporaryPassword", () => {
  it("rejects passwords shorter than the minimum", () => {
    const short = "a".repeat(PARTNER_PORTAL_TEMP_PASSWORD_MIN_LENGTH - 1);
    expect(validatePartnerPortalTemporaryPassword(short).ok).toBe(false);
  });

  it("accepts passwords at the minimum length", () => {
    const ok = "a".repeat(PARTNER_PORTAL_TEMP_PASSWORD_MIN_LENGTH);
    const result = validatePartnerPortalTemporaryPassword(ok);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(ok);
  });
});