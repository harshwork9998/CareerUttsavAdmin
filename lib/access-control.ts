import { NAV_ITEMS, ROLE_ID_BY_NAME } from "@/constants";
import type { RoleName, User } from "@/types";

export type NavItem = (typeof NAV_ITEMS)[number];

/** Routes a normal user can access. */
export const USER_ALLOWED_HREFS = [
  "/registrations",
  "/on-spot-registration",
  "/partners",
  "/seminars",
] as const;

const CAMPAIGN_SUPERUSER_ONLY = "/campaigns";

const SUPERUSER_HREFS = NAV_ITEMS.map((item) => item.href);

export const ROUTES_BY_ROLE: Record<RoleName, readonly string[]> = {
  superuser: SUPERUSER_HREFS,
  user: USER_ALLOWED_HREFS,
  gate_operator: [],
  food_operator: [],
};

export function isAdminPortalRole(role: RoleName): boolean {
  return role === "user" || role === "superuser";
}

export function canCheckInRegistrations(role: RoleName): boolean {
  return role === "user" || role === "superuser" || role === "gate_operator";
}

export function canRedeemFoodCoupons(role: RoleName): boolean {
  return role === "superuser" || role === "food_operator";
}

export function canRegisterOnSpot(role: RoleName): boolean {
  return role === "user" || role === "superuser";
}

export function getDefaultRouteForRole(role: RoleName): string {
  if (role === "superuser") return "/dashboard";
  if (role === "gate_operator") return "/gate";
  if (role === "food_operator") return "/food";
  return "/registrations";
}

export function getNavItemsForRole(
  role: RoleName,
  foodCouponsEnabled = true
): NavItem[] {
  const allowed = new Set<string>(ROUTES_BY_ROLE[role]);
  return NAV_ITEMS.filter((item) => {
    if (item.href === "/coupons" && !foodCouponsEnabled) {
      return false;
    }
    if (item.href === CAMPAIGN_SUPERUSER_ONLY) {
      return role === "superuser";
    }
    return allowed.has(item.href);
  });
}

export function canAccessRoute(role: RoleName, pathname: string): boolean {
  if (pathname === "/gate" || pathname.startsWith("/gate/")) {
    return canCheckInRegistrations(role);
  }
  if (pathname === "/food" || pathname.startsWith("/food/")) {
    return canRedeemFoodCoupons(role);
  }
  if (role === "gate_operator" || role === "food_operator") {
    return false;
  }
  if (pathname === CAMPAIGN_SUPERUSER_ONLY || pathname.startsWith(`${CAMPAIGN_SUPERUSER_ONLY}/`)) {
    return role === "superuser";
  }
  const allowed = ROUTES_BY_ROLE[role];
  return allowed.some(
    (href) => pathname === href || pathname.startsWith(`${href}/`)
  );
}

export function isSuperuser(user: User | null | undefined): boolean {
  return user?.role === "superuser" && user.status === "Active";
}

export function canLogin(user: User): boolean {
  return user.status === "Active";
}

export function loginBlockedMessage(status: User["status"]): string {
  switch (status) {
    case "Pending Approval":
      return "Your account is pending approval. You'll receive an email once a superuser approves your access.";
    case "Rejected":
      return "Your account request was not approved. Contact an administrator if you believe this is a mistake.";
    case "Inactive":
      return "Your account is inactive. Contact an administrator for access.";
    case "Suspended":
      return "Your account has been suspended. Contact an administrator.";
    default:
      return "Your account cannot sign in at this time.";
  }
}

export function roleIdFor(role: RoleName): string {
  return ROLE_ID_BY_NAME[role];
}
