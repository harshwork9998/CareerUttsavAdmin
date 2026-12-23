/**
 * Post-registration growth stays available unless
 * WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED is exactly "false".
 * Unset, empty, and any other value keep the existing growth behaviour.
 */
export function whatsappPostRegistrationGrowthEnabled(
  value: string | undefined = process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED
): boolean {
  return value?.trim().toLowerCase() !== "false";
}
