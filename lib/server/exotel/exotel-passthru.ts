import { normalizeIndianMobileInput } from "@/lib/indian-mobile";
import { canonicalizeExotelIvrDigits } from "@/lib/server/exotel/exotel-config";

const INBOUND_DIRECTIONS = new Set(["incoming", "inbound"]);

const CALL_SID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{5,127}$/;

export type ParsedExotelPassthruQuery = {
  callSid: string;
  callerPhoneLast10: string;
  destinationCanonical: string;
  direction: string;
  callTime: Date;
};

export type ParseExotelPassthruResult =
  | { ok: true; value: ParsedExotelPassthruQuery }
  | { ok: false; reason: string };

function firstNonEmpty(
  params: URLSearchParams,
  keys: readonly string[]
): string | null {
  for (const key of keys) {
    const value = params.get(key)?.trim();
    if (value) return value;
  }
  return null;
}

/**
 * Exotel Passthru (India) timestamps are documented without a timezone offset;
 * interpret ambiguous values as Asia/Kolkata (IST, UTC+05:30).
 */
export function parseExotelPassthruTimestamp(raw: string | null | undefined): Date | null {
  const value = raw?.trim();
  if (!value) return null;

  if (/[zZ]$/.test(value) || /[+-]\d{2}:\d{2}$/.test(value)) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed) : null;
  }

  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/
  );
  if (match) {
    const [, y, mo, d, h, mi, s] = match;
    const utcMs = Date.UTC(
      Number(y),
      Number(mo) - 1,
      Number(d),
      Number(h),
      Number(mi),
      Number(s)
    );
    return new Date(utcMs - 5.5 * 60 * 60 * 1000);
  }

  const fallback = Date.parse(value);
  return Number.isFinite(fallback) ? new Date(fallback) : null;
}

export function parseExotelPassthruGetRequest(
  searchParams: URLSearchParams,
  allowedIvrCanonicals: readonly string[]
): ParseExotelPassthruResult {
  const callSid = firstNonEmpty(searchParams, ["CallSid", "callSid"]);
  if (!callSid || !CALL_SID_PATTERN.test(callSid)) {
    return { ok: false, reason: "invalid_call_sid" };
  }

  const directionRaw = firstNonEmpty(searchParams, ["Direction", "direction"]);
  if (!directionRaw) {
    return { ok: false, reason: "missing_direction" };
  }
  const direction = directionRaw.toLowerCase();
  if (!INBOUND_DIRECTIONS.has(direction)) {
    return { ok: false, reason: "outbound_direction" };
  }

  const destinationRaw = firstNonEmpty(searchParams, ["CallTo", "To"]);
  if (!destinationRaw) {
    return { ok: false, reason: "missing_destination" };
  }
  const destinationCanonical = canonicalizeExotelIvrDigits(destinationRaw);
  if (!destinationCanonical) {
    return { ok: false, reason: "invalid_destination" };
  }
  const allowed = new Set(allowedIvrCanonicals);
  if (!allowed.has(destinationCanonical)) {
    return { ok: false, reason: "disallowed_destination" };
  }

  const callerRaw = firstNonEmpty(searchParams, ["CallFrom", "From"]);
  if (!callerRaw) {
    return { ok: false, reason: "missing_caller" };
  }
  const callerPhoneLast10 = normalizeIndianMobileInput(callerRaw);
  if (!callerPhoneLast10) {
    return { ok: false, reason: "invalid_caller" };
  }

  const created = parseExotelPassthruTimestamp(
    firstNonEmpty(searchParams, ["Created", "StartTime", "CurrentTime"])
  );
  const callTime = created ?? new Date();

  return {
    ok: true,
    value: {
      callSid,
      callerPhoneLast10,
      destinationCanonical,
      direction,
      callTime,
    },
  };
}