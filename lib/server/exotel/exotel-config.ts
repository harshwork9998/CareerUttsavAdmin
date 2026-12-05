import { timingSafeEqual } from "crypto";

export type ExotelMissedCallConfig = {
  enabled: boolean;
  secret: string;
  ivrNumbers: readonly string[];
};

const DEFAULT_IVR_CANONICAL = "8046810000";

export function parseExotelIvrNumbers(raw: string | undefined): string[] {
  const parts = (raw ?? DEFAULT_IVR_CANONICAL)
    .split(/[,;\s]+/)
    .map((value) => canonicalizeExotelIvrDigits(value))
    .filter((value): value is string => Boolean(value));
  if (parts.length === 0) {
    return [DEFAULT_IVR_CANONICAL];
  }
  return [...new Set(parts)];
}

/** Normalize Exotel destination numbers for comparison. */
export function canonicalizeExotelIvrDigits(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.length === 0) return null;
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  if (digits.length === 10) {
    return digits;
  }
  if (digits.length === 11 && digits.startsWith("80")) {
    return digits.slice(1);
  }
  return digits.length >= 10 ? digits.slice(-10) : null;
}

export function loadExotelMissedCallConfig(): ExotelMissedCallConfig | null {
  const enabled = process.env.EXOTEL_MISSED_CALL_ENABLED === "true";
  if (!enabled) {
    return { enabled: false, secret: "", ivrNumbers: [] };
  }

  const secret = process.env.EXOTEL_PASSTHRU_SECRET?.trim() ?? "";
  const ivrNumbers = parseExotelIvrNumbers(process.env.EXOTEL_IVR_NUMBERS);
  if (!secret) {
    return null;
  }
  return { enabled: true, secret, ivrNumbers };
}

export function verifyExotelPassthruSecret(
  provided: string | null | undefined,
  expected: string
): boolean {
  const supplied = (provided ?? "").trim();
  if (!supplied || !expected) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}