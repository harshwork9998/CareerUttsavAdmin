import { redirect } from "next/navigation";

import { CouponsView } from "@/features/coupons/coupons-view";
import { couponsAdminRedirectPath } from "@/lib/coupons/food-coupons-enabled";

export const dynamic = "force-dynamic";

export default function CouponsPage() {
  const destination = couponsAdminRedirectPath();
  if (destination) {
    redirect(destination);
  }
  return <CouponsView />;
}
