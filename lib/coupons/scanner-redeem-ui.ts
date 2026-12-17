import type { FoodZone } from "@/lib/coupons/food-zone";
import { foodZoneLabel } from "@/lib/coupons/food-zone";

export type FoodScannerRedeemOutcome =
  | "redeemed"
  | "already_redeemed"
  | "invalid"
  | "registration_qr"
  | "unknown"
  | "refreshment_blocked_hours"
  | "organizer_cooldown"
  | "wrong_zone"
  | "operator_unassigned"
  | "not_issued"
  | "revoked";

export type FoodScannerServing =
  | "LUNCH"
  | "REFRESHMENT_FIRST"
  | "REFRESHMENT_SECOND";

export type FoodScannerResult = {
  outcome: FoodScannerRedeemOutcome;
  meal?: "LUNCH" | "SNACKS";
  serving?: FoodScannerServing;
  message?: string;
  recipientZone?: FoodZone;
};

export function foodScannerServingTitle(
  serving: FoodScannerServing | undefined,
  meal?: "LUNCH" | "SNACKS"
): string {
  if (serving === "LUNCH") return "Lunch Lounge";
  if (serving === "REFRESHMENT_FIRST") return "Refreshment — first serving";
  if (serving === "REFRESHMENT_SECOND") return "Refreshment — second serving";
  return meal === "LUNCH" ? "Lunch Lounge" : "Refreshment Pass";
}

/** Headline copy for the scanner result panel. */
export function foodScannerSuccessHeadline(
  result: FoodScannerResult,
  success: boolean
): string {
  if (result.outcome === "not_issued") return "Coupon not issued";
  if (result.outcome === "revoked") return "Coupon revoked";
  if (result.outcome === "operator_unassigned") {
    return "Food zone not assigned";
  }
  if (result.outcome === "wrong_zone") {
    return "Wrong zone";
  }
  if (result.outcome === "refreshment_blocked_hours") {
    return "Refreshment unavailable 12:30 PM – 3:00 PM IST";
  }
  if (result.outcome === "organizer_cooldown") {
    return "Wait before another serving";
  }
  if (!success) {
    if (result.serving === "REFRESHMENT_FIRST") return "Already redeemed — first serving";
    if (result.serving === "REFRESHMENT_SECOND") return "Already redeemed — second serving";
    return "Already redeemed today";
  }
  if (result.serving === "LUNCH") return "Lunch redemption successful";
  if (result.serving === "REFRESHMENT_FIRST") return "First refreshment serving successful";
  if (result.serving === "REFRESHMENT_SECOND") return "Second refreshment serving successful";
  return "Redemption successful";
}

export function foodScannerIsSuccessfulRedemption(result: FoodScannerResult): boolean {
  return result.outcome === "redeemed";
}

export function foodScannerIsErrorPanel(result: FoodScannerResult): boolean {
  return (
    result.outcome === "invalid" ||
    result.outcome === "unknown" ||
    result.outcome === "registration_qr" ||
    result.outcome === "wrong_zone" ||
    result.outcome === "operator_unassigned" ||
    result.outcome === "refreshment_blocked_hours" ||
    result.outcome === "already_redeemed" ||
    result.outcome === "not_issued" ||
    result.outcome === "revoked"
  );
}

export function foodScannerWrongZoneDetail(zone: FoodZone | undefined): string | null {
  if (!zone) return null;
  return `Assigned zone: ${foodZoneLabel(zone)}`;
}