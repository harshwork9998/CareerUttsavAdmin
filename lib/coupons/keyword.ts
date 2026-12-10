export type FoodCouponKeyword = "lunch" | "snacks";

export function parseFoodCouponKeyword(text: string | null | undefined): FoodCouponKeyword | null {
  const value = text?.trim().toLowerCase();
  if (value === "lunch") return "lunch";
  if (value === "snacks" || value === "snack") return "snacks";
  return null;
}

/** An in-progress registration turn keeps the message. A greeting screen does not. */
export function foodCouponKeywordYieldsToRegistration(
  conversation: { status?: string | null; currentStep?: string | null } | null | undefined
): boolean {
  if (!conversation) return false;
  if (conversation.status === "READY_TO_REGISTER") return true;
  return (
    conversation.status === "ACTIVE" &&
    Boolean(conversation.currentStep) &&
    conversation.currentStep !== "AWAITING_START"
  );
}