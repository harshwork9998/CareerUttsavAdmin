"use client";

import { AuthGuard } from "@/components/auth/auth-guard";
import { FoodCouponScanner } from "@/features/food/food-coupon-scanner";

export default function FoodPage() {
  return (
    <AuthGuard>
      <FoodCouponScanner />
    </AuthGuard>
  );
}
