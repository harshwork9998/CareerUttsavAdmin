import { AuthGuard } from "@/components/auth/auth-guard";
import { AdminLayout } from "@/components/layout/admin-layout";
import { foodCouponsEnabled } from "@/lib/coupons/food-coupons-enabled";

export const dynamic = "force-dynamic";

export default function AdminRouteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard>
      <AdminLayout foodCouponsEnabled={foodCouponsEnabled()}>{children}</AdminLayout>
    </AuthGuard>
  );
}
