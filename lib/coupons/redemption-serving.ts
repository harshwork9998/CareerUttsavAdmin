import { ATTENDANCE_TIME_ZONE } from "@/lib/registration-attendance";

export const COUPON_REDEMPTION_SERVING_SLOT = {
  LUNCH: "LUNCH",
  REFRESHMENT_MORNING: "REFRESHMENT_MORNING",
  REFRESHMENT_AFTERNOON: "REFRESHMENT_AFTERNOON",
  REFRESHMENT_DAILY_LEGACY: "REFRESHMENT_DAILY_LEGACY",
  REFRESHMENT_HISTORICAL_AMBIGUOUS: "REFRESHMENT_HISTORICAL_AMBIGUOUS",
} as const;

export type CouponRedemptionServingSlot =
  (typeof COUPON_REDEMPTION_SERVING_SLOT)[keyof typeof COUPON_REDEMPTION_SERVING_SLOT];

export type RefreshmentEligibility =
  | { kind: "morning" }
  | { kind: "afternoon" }
  | { kind: "blocked_window" };

type IstClock = {
  hour: number;
  minute: number;
  second: number;
};

export function istClockParts(instant: Date): IstClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ATTENDANCE_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(instant);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const second = Number(parts.find((p) => p.type === "second")?.value ?? "0");
  return { hour, minute, second };
}

/** Morning: midnight until strictly before 13:00 IST. Blocked: 13:00–14:59:59. Afternoon: from 15:00. */
export function refreshmentEligibilityAt(instant: Date): RefreshmentEligibility {
  const { hour } = istClockParts(instant);
  if (hour < 13) return { kind: "morning" };
  if (hour < 15) return { kind: "blocked_window" };
  return { kind: "afternoon" };
}

export function servingSlotForRefreshment(eligibility: RefreshmentEligibility): CouponRedemptionServingSlot | null {
  if (eligibility.kind === "morning") return COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING;
  if (eligibility.kind === "afternoon") return COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON;
  return null;
}

export function refreshmentSlotConsumesEntitlement(slot: CouponRedemptionServingSlot): boolean {
  return (
    slot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_MORNING ||
    slot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_AFTERNOON ||
    slot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_DAILY_LEGACY ||
    slot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_HISTORICAL_AMBIGUOUS
  );
}

export function legacyRefreshmentSlotsBlockAllNewRedemptions(
  slots: readonly CouponRedemptionServingSlot[]
): boolean {
  return slots.some(
    (slot) =>
      slot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_DAILY_LEGACY ||
      slot === COUPON_REDEMPTION_SERVING_SLOT.REFRESHMENT_HISTORICAL_AMBIGUOUS
  );
}