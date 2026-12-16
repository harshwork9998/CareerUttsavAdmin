import {
  INDIAN_MOBILE_ERROR,
  normalizeIndianMobileInput,
} from "@/lib/indian-mobile";
import { BULK_MSG } from "@/lib/bulk-registration/constants";

export function readBulkMobileCell(
  value: unknown
): { ok: true; mobile: string } | { ok: false; message: string } {
  if (value == null) {
    return { ok: false, message: BULK_MSG.mobileRequired };
  }
  if (typeof value === "string" && value.trim() === "") {
    return { ok: false, message: BULK_MSG.mobileRequired };
  }

  const asText = coerceMobileText(value);
  if (!asText.ok) return asText;

  const mobile = normalizeIndianMobileInput(asText.text);
  if (!mobile) {
    return { ok: false, message: `Mobile: ${INDIAN_MOBILE_ERROR}` };
  }
  return { ok: true, mobile };
}

function coerceMobileText(
  value: unknown
): { ok: true; text: string } | { ok: false; message: string } {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isSafeInteger(value)) {
      return { ok: false, message: BULK_MSG.mobileAmbiguous };
    }
    return { ok: true, text: String(value) };
  }
  if (typeof value !== "string") {
    return { ok: false, message: BULK_MSG.mobileAmbiguous };
  }

  const trimmed = value.trim();
  if (/e/i.test(trimmed)) {
    const compact = trimmed.replace(/\s/g, "");
    if (!/^[+-]?\d+(\.\d+)?e[+-]?\d+$/i.test(compact)) {
      return { ok: false, message: BULK_MSG.mobileAmbiguous };
    }
    const parsed = Number(compact);
    if (!Number.isFinite(parsed) || !Number.isSafeInteger(parsed)) {
      return { ok: false, message: BULK_MSG.mobileAmbiguous };
    }
    const digits = String(parsed);
    if (Number(digits) !== parsed) {
      return { ok: false, message: BULK_MSG.mobileAmbiguous };
    }
    return { ok: true, text: digits };
  }
  if (trimmed.includes(".")) {
    return { ok: false, message: BULK_MSG.mobileAmbiguous };
  }
  return { ok: true, text: trimmed };
}
