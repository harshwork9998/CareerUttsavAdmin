/** Minimum length for portal temporary passwords (matches access email send guard). */
export const PARTNER_PORTAL_TEMP_PASSWORD_MIN_LENGTH = 12;

export const PARTNER_PORTAL_TEMP_PASSWORD_MAX_LENGTH = 128;

export type PartnerPortalTempPasswordValidation =
  | { ok: true; value: string }
  | { ok: false; error: string };

export function validatePartnerPortalTemporaryPassword(
  password: unknown
): PartnerPortalTempPasswordValidation {
  if (typeof password !== "string") {
    return { ok: false, error: "Temporary password is required." };
  }
  const value = password.trim();
  if (value.length < PARTNER_PORTAL_TEMP_PASSWORD_MIN_LENGTH) {
    return {
      ok: false,
      error: `Temporary password must be at least ${PARTNER_PORTAL_TEMP_PASSWORD_MIN_LENGTH} characters.`,
    };
  }
  if (value.length > PARTNER_PORTAL_TEMP_PASSWORD_MAX_LENGTH) {
    return {
      ok: false,
      error: `Temporary password must be at most ${PARTNER_PORTAL_TEMP_PASSWORD_MAX_LENGTH} characters.`,
    };
  }
  return { ok: true, value };
}