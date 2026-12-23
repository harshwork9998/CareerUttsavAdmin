import { afterEach, describe, expect, it } from "vitest";

import { whatsappPostRegistrationGrowthEnabled } from "@/lib/server/whatsapp/whatsapp-post-registration-growth-enabled";

const original = process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED;

afterEach(() => {
  if (original === undefined) {
    delete process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED;
  } else {
    process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED = original;
  }
});

describe("whatsapp post-registration growth kill switch", () => {
  it("stays enabled unless the flag is exactly false", () => {
    expect(whatsappPostRegistrationGrowthEnabled(undefined)).toBe(true);
    expect(whatsappPostRegistrationGrowthEnabled("")).toBe(true);
    expect(whatsappPostRegistrationGrowthEnabled("true")).toBe(true);
    expect(whatsappPostRegistrationGrowthEnabled("false")).toBe(false);
    expect(whatsappPostRegistrationGrowthEnabled(" FALSE ")).toBe(false);
  });
});
