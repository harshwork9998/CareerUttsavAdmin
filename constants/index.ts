export const BRAND = {
  primary: "#1F3864",
  secondary: "#0E7C7B",
  accent: "#3B82F6",
  name: "Career Uttsav",
  org: "K2 Group",
  logo: "/images/career-uttsav-logo.png?v=3",
} as const;

export const NAV_ITEMS = [
  { title: "Dashboard", href: "/dashboard", icon: "LayoutDashboard" },
  { title: "Events", href: "/events", icon: "CalendarDays" },
  { title: "Registrations", href: "/registrations", icon: "Users" },
  { title: "On-Spot Registration", href: "/on-spot-registration", icon: "ClipboardList" },
  { title: "Campaigns", href: "/campaigns", icon: "Megaphone" },
  { title: "Partners", href: "/partners", icon: "Handshake" },
  { title: "Coupons", href: "/coupons", icon: "Ticket" },
  { title: "Seminars", href: "/seminars", icon: "Mic2" },
  { title: "Users", href: "/users", icon: "UserCog" },
] as const;

export const ROLES = ["user", "superuser", "gate_operator", "food_operator"] as const;

export const ROLE_ID_BY_NAME: Record<(typeof ROLES)[number], string> = {
  user: "role-user",
  superuser: "role-superuser",
  gate_operator: "role-gate-operator",
  food_operator: "role-food-operator",
};

export const ROLE_LABELS: Record<(typeof ROLES)[number], string> = {
  user: "User",
  superuser: "Superuser",
  gate_operator: "Gate Operator",
  food_operator: "Food Operator",
};

export const REGISTRATION_STATUSES = [
  "Confirmed",
  "Checked In",
] as const;

export const UNIVERSITY_STATUSES = [
  "Pending",
  "Approved",
  "Rejected",
  "Changes Requested",
] as const;

export const PARTNER_CATEGORIES = [
  "Platinum Sponsor",
  "Gold Sponsor",
  "Silver Sponsor",
  "Media Partner",
  "Technology Partner",
  "Education Partner",
] as const;

/** Partner onboarding lifecycle (university sponsors). */
export const PARTNER_LIFECYCLE_STAGES = [
  "New",
  "Contacted",
  "Meeting Scheduled",
  "Negotiation",
  "Confirmed",
  "Not Proceeding",
] as const;

export const SPONSORSHIP_TIERS = [
  "Presenting Partner",
  "Co-Presenting Partner",
  "University Partner",
  "Knowledge Partner (Gold)",
  "Knowledge Partner (Silver)",
  "Education Partner",
  "Stall Partner",
] as const;

export const RELATIONSHIP_OWNER_ORGS = ["K2", "IES"] as const;

export {
  PARTNER_DELIVERABLE_DEFINITIONS,
  STALL_SIZE_OPTIONS,
  BOOK_AD_PLUS2_OPTIONS,
  PANEL_DURATION_OPTIONS,
  STALL_LOGO_POSITIONING_OPTIONS,
  BOOK_PREMIUM_SPOT_OPTIONS,
  PRE_REG_ACCESS_OPTIONS,
  buildDeliverablesForTier,
  applyTierDefaultsPreservingCustom,
  normalizeDeliverableOptions,
  deliverableOptionLabel,
} from "./partner-deliverables";
export type {
  PartnerDeliverableKey,
  DeliverableDefinition,
} from "./partner-deliverables";

/** Default page size for standard Admin data tables. */
export const DEFAULT_TABLE_PAGE_SIZE = 50;

export function tablePageWindow(
  page: number,
  totalItems: number,
  pageSize = DEFAULT_TABLE_PAGE_SIZE
) {
  const safePage = Math.max(1, page);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const start = (safePage - 1) * pageSize;
  return {
    totalPages,
    start,
    startItem: totalItems === 0 ? 0 : start + 1,
    endItem: Math.min(safePage * pageSize, totalItems),
  };
}

export const EVENT_STATUSES = ["Draft", "Published", "Live", "Completed", "Archived"] as const;

export const MOCK_ADMIN = {
  email: "admin@careeruttsav.com",
  password: "admin123",
};
