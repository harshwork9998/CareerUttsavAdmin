import type {
  RegistrationAttemptRecord,
  RegistrationAttemptSource,
} from "@/lib/registration-attempt";
import { TELEPHONY_MISSED_CALL_ATTEMPT_STEP } from "@/lib/registration-attempt";
import type { RegistrationSource } from "@/lib/registration-source";
import {
  getRegistrationAttempt,
  listInProgressRegistrationAttemptsForPhone,
} from "@/lib/server/registration-attempt-store";

export function registrationSourceFromAttemptSource(
  source: RegistrationAttemptSource
): RegistrationSource {
  if (source === "WHATSAPP") return "WHATSAPP";
  if (source === "WEBSITE") return "WEBSITE";
  if (source === "TELEPHONY") return "TELEPHONY";
  return "WEBSITE";
}

export function registrationAttemptLastStepForSource(
  source: RegistrationSource
): RegistrationAttemptRecord["lastStep"] | undefined {
  if (source === "WHATSAPP") return "FINISH_REGISTRATION";
  if (source === "WEBSITE") return "INTERESTS";
  if (source === "TELEPHONY") return TELEPHONY_MISSED_CALL_ATTEMPT_STEP;
  return undefined;
}

export type ResolvedStudentAttemptAttribution = {
  attemptId: string | null;
  source: RegistrationSource;
  linkedAttempt: RegistrationAttemptRecord | null;
};

function pickEarliestAttempt(
  attempts: readonly RegistrationAttemptRecord[]
): RegistrationAttemptRecord | null {
  if (attempts.length === 0) return null;
  let best = attempts[0]!;
  for (const attempt of attempts.slice(1)) {
    const a = Date.parse(attempt.startedAt);
    const b = Date.parse(best.startedAt);
    if (Number.isFinite(a) && Number.isFinite(b) && a < b) {
      best = attempt;
    }
  }
  return best;
}

/**
 * Server-side attribution for public student registration completion.
 * Clients cannot drive Telephony via attemptId; earliest open attempt wins.
 */
export async function resolveStudentRegistrationAttemptForCompletion(input: {
  eventId: string;
  phoneLast10: string | null;
  clientAttemptId?: string | null;
}): Promise<
  | { ok: true; value: ResolvedStudentAttemptAttribution }
  | { ok: false; error: string }
> {
  const phoneLast10 = input.phoneLast10?.trim() ?? "";
  if (phoneLast10.length < 10) {
    return { ok: false, error: "Registration attempt is not open for this mobile number." };
  }

  const clientAttemptId = input.clientAttemptId?.trim() || null;
  let clientAttempt: RegistrationAttemptRecord | null = null;
  if (clientAttemptId) {
    clientAttempt = await getRegistrationAttempt(clientAttemptId);
    if (!clientAttempt || clientAttempt.status !== "IN_PROGRESS") {
      return {
        ok: false,
        error: "Registration attempt is not open for this mobile number.",
      };
    }
    if (clientAttempt.source === "TELEPHONY") {
      return {
        ok: false,
        error: "Registration attempt is not open for this mobile number.",
      };
    }
    if (clientAttempt.eventId !== input.eventId) {
      return {
        ok: false,
        error: "Registration attempt is not open for this mobile number.",
      };
    }
    if (clientAttempt.phoneLast10 !== phoneLast10) {
      return {
        ok: false,
        error: "Registration attempt is not open for this mobile number.",
      };
    }
  }

  const inProgress = await listInProgressRegistrationAttemptsForPhone({
    eventId: input.eventId,
    phoneLast10,
  });

  const winner = pickEarliestAttempt(inProgress);
  if (!winner) {
    if (clientAttempt) {
      return {
        ok: true,
        value: {
          attemptId: clientAttempt.id,
          source: registrationSourceFromAttemptSource(clientAttempt.source),
          linkedAttempt: clientAttempt,
        },
      };
    }
    return {
      ok: true,
      value: { attemptId: null, source: "WEBSITE", linkedAttempt: null },
    };
  }

  if (clientAttemptId && clientAttempt && winner.id !== clientAttempt.id) {
    // Earliest channel wins (Telephony does not override older Website/WhatsApp).
  }

  return {
    ok: true,
    value: {
      attemptId: winner.id,
      source: registrationSourceFromAttemptSource(winner.source),
      linkedAttempt: winner,
    },
  };
}