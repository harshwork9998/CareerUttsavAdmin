export const ORGANIZER_REPEAT_COOLDOWN_MS = 20_000;

export function isOrganizerDesignation(value: string | null | undefined): boolean {
  return (value ?? "").trim().toLowerCase() === "organizer";
}

export type SlotRedemptionRecord = {
  servingSlot: string;
  redeemedAt: Date;
  idempotencyKey: string | null;
  unlimitedRepeat: boolean;
};

export type RepeatPlan =
  | { kind: "replay"; redeemedAt: Date }
  | { kind: "cooldown"; redeemedAt: Date }
  | { kind: "already"; redeemedAt: Date }
  | { kind: "insert"; unlimitedRepeat: boolean };

export function planSlotRedemption(input: {
  organizer: boolean;
  slot: string;
  now: Date;
  idempotencyKey: string | null;
  rows: SlotRedemptionRecord[];
  legacyBlocksNewRefreshment: boolean;
}): RepeatPlan {
  if (input.idempotencyKey) {
    const replay = input.rows.find((row) => row.idempotencyKey === input.idempotencyKey);
    if (replay) return { kind: "replay", redeemedAt: replay.redeemedAt };
  }
  if (input.legacyBlocksNewRefreshment && input.slot !== "LUNCH") {
    return { kind: "already", redeemedAt: input.rows[0]?.redeemedAt ?? input.now };
  }
  const slotRows = input.rows.filter((row) => row.servingSlot === input.slot);
  if (!input.organizer) {
    const taken = slotRows[0];
    if (taken) return { kind: "already", redeemedAt: taken.redeemedAt };
    return { kind: "insert", unlimitedRepeat: false };
  }
  const latest = slotRows.reduce<SlotRedemptionRecord | null>((best, row) => {
    if (!best || row.redeemedAt.getTime() > best.redeemedAt.getTime()) return row;
    return best;
  }, null);
  if (
    latest &&
    input.now.getTime() - latest.redeemedAt.getTime() < ORGANIZER_REPEAT_COOLDOWN_MS
  ) {
    return { kind: "cooldown", redeemedAt: latest.redeemedAt };
  }
  return { kind: "insert", unlimitedRepeat: true };
}
