export const FOOD_COUPONS_DISABLED_MESSAGE =
  "Digital food coupons are disabled. Please use physical passes.";

/**
 * Coupons stay available unless FOOD_COUPONS_ENABLED is exactly "false".
 * Unset, empty, and any other value keep the existing coupon behaviour.
 */
export function foodCouponsEnabled(
  value: string | undefined = process.env.FOOD_COUPONS_ENABLED
): boolean {
  return value?.trim().toLowerCase() !== "false";
}

export class FoodCouponsDisabledError extends Error {
  constructor() {
    super(FOOD_COUPONS_DISABLED_MESSAGE);
    this.name = "FoodCouponsDisabledError";
  }
}

export function assertFoodCouponsEnabled(): void {
  if (!foodCouponsEnabled()) {
    throw new FoodCouponsDisabledError();
  }
}

export function couponsAdminRedirectPath(
  enabled: boolean = foodCouponsEnabled()
): "/dashboard" | null {
  return enabled ? null : "/dashboard";
}
