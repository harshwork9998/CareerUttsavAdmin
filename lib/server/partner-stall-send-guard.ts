import type { PartnerCommunicationLogEntry } from "@/lib/server/partner-communication-log";

const RECENT_IDEMPOTENCY_MS = 15 * 60 * 1000;

export type StallSendResult =
  | { ok: true; messageId: string; deduplicated?: boolean; historyPersisted?: boolean; warning?: string }
  | { ok: false; error: string };

const inFlight = new Map<string, Promise<StallSendResult>>();

export function stallSendGuardKey(input: {
  partnerId: string;
  eventId: string;
  sendIdempotencyKey: string;
}): string {
  return `${input.partnerId}:${input.eventId}:${input.sendIdempotencyKey.trim()}`;
}

export function findAcceptedStallSendByIdempotencyKey(
  entries: PartnerCommunicationLogEntry[],
  sendIdempotencyKey: string
): PartnerCommunicationLogEntry | undefined {
  const key = sendIdempotencyKey.trim();
  if (!key) return undefined;
  const cutoff = Date.now() - RECENT_IDEMPOTENCY_MS;
  return [...entries]
    .reverse()
    .find((entry) => {
      if (entry.communicationType !== "STALL_ALLOCATION_COMMUNICATION") return false;
      if (Date.parse(entry.sentAt) < cutoff) return false;
      return entry.metadata?.sendIdempotencyKey === key;
    });
}

/** Coalesce concurrent duplicate POSTs for the same idempotency key. */
export function runStallSendSingleflight(
  guardKey: string,
  work: () => Promise<StallSendResult>
): Promise<StallSendResult> {
  const existing = inFlight.get(guardKey);
  if (existing) return existing;
  const promise = work().finally(() => {
    inFlight.delete(guardKey);
  });
  inFlight.set(guardKey, promise);
  return promise;
}

export function resetStallSendGuardForTests(): void {
  inFlight.clear();
}