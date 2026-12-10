export type FoodScannerRedeemOutcome =
  | "redeemed"
  | "already_redeemed"
  | "invalid"
  | "registration_qr"
  | "unknown"
  | "refreshment_blocked_hours";

export type FoodScannerServing =
  | "LUNCH"
  | "REFRESHMENT_FIRST"
  | "REFRESHMENT_SECOND";

export type FoodScannerResult = {
  outcome: FoodScannerRedeemOutcome;
  meal?: "LUNCH" | "SNACKS";
  serving?: FoodScannerServing;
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
  if (result.outcome === "refreshment_blocked_hours") {
    return "Refreshment unavailable 1 PM – 3 PM IST";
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