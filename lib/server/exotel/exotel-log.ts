export function maskPhoneLast10(phoneLast10: string | null | undefined): string {
  const digits = (phoneLast10 ?? "").replace(/\D/g, "");
  if (digits.length < 4) return "****";
  return `******${digits.slice(-4)}`;
}

type ExotelLogEvent =
  | "callback_received"
  | "lead_created"
  | "lead_reused"
  | "lead_preserved_other_source"
  | "duplicate_callback"
  | "student_already_registered"
  | "invalid_callback"
  | "processing_failure"
  | "integration_disabled"
  | "unauthorized";

export function logExotelMissedCall(
  event: ExotelLogEvent,
  fields?: Record<string, string | number | boolean | null | undefined>
): void {
  const safe: Record<string, string | number | boolean> = { event };
  if (fields) {
    for (const [key, value] of Object.entries(fields)) {
      if (value === null || value === undefined) continue;
      if (typeof value === "string" && /phone|secret|token|key/i.test(key)) {
        continue;
      }
      safe[key] = value;
    }
  }
  console.info("[exotel-missed-call]", safe);
}