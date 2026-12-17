import type { FoodZone } from "@/lib/coupons/food-zone";
import { foodZoneLabel, defaultFoodZoneForSourceKind } from "@/lib/coupons/food-zone";
import { isOrganizerDesignation, planSlotRedemption } from "@/lib/coupons/organizer-redemption";
import {
  COUPON_REDEMPTION_SERVING_SLOT,
  legacyRefreshmentSlotsBlockAllNewRedemptions,
  refreshmentEligibilityAt,
  servingSlotForRefreshment,
  type CouponRedemptionServingSlot,
} from "@/lib/coupons/redemption-serving";
import { normalizeIndianMobileInput } from "@/lib/indian-mobile";
import { istCalendarDate } from "@/lib/registration-attendance";

export const FOOD_SEARCH_RESULT_LIMIT = 20;
export const COUPON_NOT_ISSUED_MESSAGE =
  "Coupon not issued. Please contact the administrator.";

export type FoodSearchSource = "employee" | "representative";

export type FoodSearchCandidate = {
  mobileLast10: string;
  name: string;
  designation: string;
  institution: string;
  source: FoodSearchSource;
  groupName: string | null;
  mobileNumber: string;
};

export type FoodSearchCoupon = {
  mealType: "LUNCH" | "SNACKS";
  revoked: boolean;
  redemptions: { servingSlot: string; redeemedAt: string; redeemedOn: string }[];
};

export type FoodMealAvailability = {
  issued: boolean;
  revoked: boolean;
  eligible: boolean;
  label: string;
};

export type FoodSearchResult = {
  mobileLast10: string;
  mobileNumber: string;
  name: string;
  designation: string;
  institution: string;
  foodZone: FoodZone;
  foodZoneLabel: string;
  lunch: FoodMealAvailability;
  refreshments: FoodMealAvailability;
};

export function foodSearchQueryDigits(query: string): string {
  return query.replace(/\D/g, "");
}

export function foodSearchQueryAccepted(query: string): boolean {
  const trimmed = query.trim();
  const digits = foodSearchQueryDigits(trimmed);
  if (digits.length >= 4 && digits.length === trimmed.replace(/[\s+-]/g, "").length) {
    return digits.length >= 4;
  }
  if (normalizeIndianMobileInput(trimmed)) return true;
  return trimmed.length >= 2 && digits.length !== trimmed.length;
}

export function rankFoodSearchCandidates(
  query: string,
  candidates: readonly FoodSearchCandidate[]
): FoodSearchCandidate[] {
  const trimmed = query.trim().toLowerCase();
  const digits = foodSearchQueryDigits(query);
  const exactMobile = normalizeIndianMobileInput(query);
  const scored = candidates
    .map((candidate) => {
      const name = candidate.name.toLowerCase();
      let score = 0;
      if (exactMobile && candidate.mobileLast10 === exactMobile) score += 100;
      else if (digits.length >= 4 && candidate.mobileLast10.includes(digits)) score += 40;
      if (trimmed.length >= 2 && name === trimmed) score += 80;
      else if (trimmed.length >= 2 && name.startsWith(trimmed)) score += 50;
      else if (trimmed.length >= 2 && name.includes(trimmed)) score += 20;
      return { candidate, score };
    })
    .filter((row) => row.score > 0)
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      const name = left.candidate.name.localeCompare(right.candidate.name);
      if (name !== 0) return name;
      return left.candidate.mobileLast10.localeCompare(right.candidate.mobileLast10);
    });
  const seen = new Set<string>();
  const unique: FoodSearchCandidate[] = [];
  for (const row of scored) {
    if (seen.has(row.candidate.mobileLast10)) continue;
    seen.add(row.candidate.mobileLast10);
    unique.push(row.candidate);
    if (unique.length >= FOOD_SEARCH_RESULT_LIMIT) break;
  }
  return unique;
}

function mealAvailability(input: {
  meal: "LUNCH" | "SNACKS";
  coupon: FoodSearchCoupon | undefined;
  organizer: boolean;
  now: Date;
  today: string;
}): FoodMealAvailability {
  if (!input.coupon) {
    return { issued: false, revoked: false, eligible: false, label: "Not issued" };
  }
  if (input.coupon.revoked) {
    return { issued: true, revoked: true, eligible: false, label: "Revoked" };
  }
  const todayRows = input.coupon.redemptions
    .filter((row) => row.redeemedOn === input.today)
    .map((row) => ({
      servingSlot: row.servingSlot,
      redeemedAt: new Date(row.redeemedAt),
      idempotencyKey: null,
      unlimitedRepeat: false,
    }));
  if (input.meal === "SNACKS") {
    const eligibility = refreshmentEligibilityAt(input.now);
    const slot = servingSlotForRefreshment(eligibility);
    if (!slot) {
      return { issued: true, revoked: false, eligible: false, label: "Not served now" };
    }
    const plan = planSlotRedemption({
      organizer: input.organizer,
      slot,
      now: input.now,
      idempotencyKey: null,
      rows: todayRows,
      legacyBlocksNewRefreshment: legacyRefreshmentSlotsBlockAllNewRedemptions(
        todayRows.map((row) => row.servingSlot as CouponRedemptionServingSlot)
      ),
    });
    if (plan.kind === "insert") {
      return { issued: true, revoked: false, eligible: true, label: "Eligible" };
    }
    if (plan.kind === "cooldown") {
      return { issued: true, revoked: false, eligible: false, label: "Wait 20 seconds" };
    }
    return { issued: true, revoked: false, eligible: false, label: "Already redeemed" };
  }
  const plan = planSlotRedemption({
    organizer: input.organizer,
    slot: COUPON_REDEMPTION_SERVING_SLOT.LUNCH,
    now: input.now,
    idempotencyKey: null,
    rows: todayRows,
    legacyBlocksNewRefreshment: false,
  });
  if (plan.kind === "insert") {
    return { issued: true, revoked: false, eligible: true, label: "Eligible" };
  }
  if (plan.kind === "cooldown") {
    return { issued: true, revoked: false, eligible: false, label: "Wait 20 seconds" };
  }
  return { issued: true, revoked: false, eligible: false, label: "Already redeemed" };
}

export function buildFoodSearchResults(input: {
  query: string;
  operatorZone: FoodZone;
  candidates: readonly FoodSearchCandidate[];
  recipientZoneByMobile: ReadonlyMap<string, FoodZone>;
  couponsByMobile: ReadonlyMap<string, FoodSearchCoupon[]>;
  now: Date;
}): FoodSearchResult[] {
  const today = istCalendarDate(input.now);
  const inZone = input.candidates.filter((candidate) => {
    const storedZone = input.recipientZoneByMobile.get(candidate.mobileLast10);
    const zone =
      storedZone ??
      defaultFoodZoneForSourceKind(candidate.source === "employee" ? "employee" : "representative");
    return zone === input.operatorZone;
  });
  const ranked = rankFoodSearchCandidates(input.query, inZone);
  const results: FoodSearchResult[] = [];
  for (const candidate of ranked) {
    const storedZone = input.recipientZoneByMobile.get(candidate.mobileLast10);
    const zone =
      storedZone ??
      defaultFoodZoneForSourceKind(candidate.source === "employee" ? "employee" : "representative");
    if (!zone || zone !== input.operatorZone) continue;
    const coupons = input.couponsByMobile.get(candidate.mobileLast10) ?? [];
    const lunch = coupons.find((coupon) => coupon.mealType === "LUNCH");
    const snacks = coupons.find((coupon) => coupon.mealType === "SNACKS");
    const organizer =
      candidate.source === "employee" && isOrganizerDesignation(candidate.designation);
    results.push({
      mobileLast10: candidate.mobileLast10,
      mobileNumber: candidate.mobileNumber || candidate.mobileLast10,
      name: candidate.name,
      designation: candidate.designation,
      institution: candidate.institution,
      foodZone: zone,
      foodZoneLabel: foodZoneLabel(zone),
      lunch: mealAvailability({ meal: "LUNCH", coupon: lunch, organizer, now: input.now, today }),
      refreshments: mealAvailability({
        meal: "SNACKS",
        coupon: snacks,
        organizer,
        now: input.now,
        today,
      }),
    });
  }
  return results;
}

export function foodManualNextRecipient() {
  return {
    query: "",
    results: [] as FoodSearchResult[],
    selectedMobile: null as string | null,
    pendingMeal: null as "LUNCH" | "SNACKS" | null,
    result: null,
    focusSearch: true,
    mode: "search" as const,
  };
}
