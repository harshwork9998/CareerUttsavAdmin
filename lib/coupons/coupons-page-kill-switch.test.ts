import { afterEach, describe, expect, it, vi } from "vitest";

const redirect = vi.hoisted(() =>
  vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  })
);

vi.mock("next/navigation", () => ({
  redirect,
}));

vi.mock("@/features/coupons/coupons-view", () => ({
  CouponsView: () => null,
}));

const original = process.env.FOOD_COUPONS_ENABLED;

afterEach(() => {
  redirect.mockClear();
  if (original === undefined) delete process.env.FOOD_COUPONS_ENABLED;
  else process.env.FOOD_COUPONS_ENABLED = original;
});

describe("coupons page kill switch", () => {
  it("redirects /coupons to /dashboard when coupons are disabled", async () => {
    process.env.FOOD_COUPONS_ENABLED = "false";
    const { default: CouponsPage } = await import("@/app/(admin)/coupons/page");
    expect(() => CouponsPage()).toThrow("REDIRECT:/dashboard");
    expect(redirect).toHaveBeenCalledWith("/dashboard");
  });
});
