import { describe, expect, it } from "vitest";

import { COUPON_REDEMPTION_SERVING_SLOT } from "@/lib/coupons/redemption-serving";
import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import { istCalendarDate } from "@/lib/registration-attendance";
import type { FoodZone } from "@/lib/coupons/food-zone";
import { redeemFoodCoupon, type FoodRedemptionStore } from "@/lib/server/coupons/redeem";

const OPERATOR_ZONE: FoodZone = "ZONE_1";

const LUNCH_TOKEN = "lunch-token-abcdefghijklmnopqrstuvwxyz";
const SNACKS_TOKEN = "snacks-token-abcdefghijklmnopqrstuvwxyz";

function store() {
  const coupons = new Map([
    [
      LUNCH_TOKEN,
      {
        id: "coupon-lunch",
        mealType: "LUNCH" as const,
        recipientName: "Asha Rao",
        designation: "Dean",
        institution: "River College",
        recipientZone: OPERATOR_ZONE,
      },
    ],
    [
      SNACKS_TOKEN,
      {
        id: "coupon-snacks",
        mealType: "SNACKS" as const,
        recipientName: "Asha Rao",
        designation: "Dean",
        institution: "River College",
        recipientZone: OPERATOR_ZONE,
      },
    ],
  ]);
  const rows = new Map<
    string,
    { redeemedAt: Date; servingSlot: string; idempotencyKey: string | null; unlimitedRepeat: boolean }
  >();
  let inserts = 0;
  const waiting: Array<() => void> = [];
  let holdInserts = false;
  const redemptionStore: FoodRedemptionStore = {
    async findByToken(token) {
      return coupons.get(token) ?? null;
    },
    async insertRedemption(input) {
      const key = input.unlimitedRepeat
        ? `${input.couponId}:${input.redemptionDate}:${input.servingSlot}:${input.idempotencyKey ?? inserts + 1}`
        : `${input.couponId}:${input.redemptionDate}:${input.servingSlot}`;
      if (holdInserts) {
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
          if (waiting.length === 2) waiting.splice(0).forEach((release) => release());
        });
      }
      inserts += 1;
      if (
        input.idempotencyKey &&
        [...rows.values()].some((row) => row.idempotencyKey === input.idempotencyKey)
      ) {
        return { conflict: true };
      }
      if (!input.unlimitedRepeat && rows.has(key)) return { conflict: true };
      rows.set(key, {
        redeemedAt: input.redeemedAt,
        servingSlot: input.servingSlot,
        idempotencyKey: input.idempotencyKey ?? null,
        unlimitedRepeat: Boolean(input.unlimitedRepeat),
      });
      return { ok: true };
    },
    async listRedemptionsForDate(couponId, redemptionDate) {
      const prefix = `${couponId}:${redemptionDate}:`;
      return [...rows.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([, value]) => ({
          servingSlot: value.servingSlot as (typeof COUPON_REDEMPTION_SERVING_SLOT)[keyof typeof COUPON_REDEMPTION_SERVING_SLOT],
          redeemedAt: value.redeemedAt,
          idempotencyKey: value.idempotencyKey,
          unlimitedRepeat: value.unlimitedRepeat,
        }));
    },
  };
  return {
    redemptionStore,
    rows,
    insertCount: () => inserts,
    hold() {
      holdInserts = true;
    },
  };
}

describe("food coupon redemption", () => {
  it("redeems lunch and refreshment independently on the same day", async () => {
    const { redemptionStore } = store();
    const now = new Date("2026-12-19T04:00:00.000Z");
    const lunch = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now },
      redemptionStore,
      OPERATOR_ZONE
    );
    const refreshment = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(SNACKS_TOKEN), operatorId: "op-1", now },
      redemptionStore,
      OPERATOR_ZONE
    );
    expect(lunch.outcome).toBe("redeemed");
    expect(refreshment.outcome).toBe("redeemed");
    if (lunch.outcome === "redeemed" && refreshment.outcome === "redeemed") {
      expect(lunch.serving).toBe("LUNCH");
      expect(refreshment.serving).toBe("REFRESHMENT_FIRST");
    }
  });

  it("rejects duplicate lunch redemption on the same IST date", async () => {
    const { redemptionStore, rows } = store();
    const firstAt = new Date("2026-12-18T18:30:00.000Z");
    await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now: firstAt },
      redemptionStore,
      OPERATOR_ZONE
    );
    const duplicate = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-2", now: new Date("2026-12-19T12:00:00.000Z") },
      redemptionStore,
      OPERATOR_ZONE
    );
    expect(duplicate.outcome).toBe("already_redeemed");
    expect(rows.size).toBe(1);
  });

  it("allows morning and afternoon refreshment on the same IST date", async () => {
    const { redemptionStore } = store();
    const morning = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(SNACKS_TOKEN),
        operatorId: "op-1",
        now: new Date("2026-12-19T06:00:00.000Z"),
      },
      redemptionStore,
      OPERATOR_ZONE
    );
    const afternoon = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(SNACKS_TOKEN),
        operatorId: "op-1",
        now: new Date("2026-12-19T10:00:00.000Z"),
      },
      redemptionStore,
      OPERATOR_ZONE
    );
    expect(morning.outcome).toBe("redeemed");
    expect(afternoon.outcome).toBe("redeemed");
    if (morning.outcome === "redeemed" && afternoon.outcome === "redeemed") {
      expect(morning.serving).toBe("REFRESHMENT_FIRST");
      expect(afternoon.serving).toBe("REFRESHMENT_SECOND");
    }
  });

  it("rejects duplicate morning refreshment and afternoon-only after missed morning", async () => {
    const { redemptionStore } = store();
    const blocked = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(SNACKS_TOKEN),
        operatorId: "op-1",
        now: new Date("2026-12-19T07:30:00.000Z"),
      },
      redemptionStore,
      OPERATOR_ZONE
    );
    expect(blocked.outcome).toBe("refreshment_blocked_hours");

    const afternoon = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(SNACKS_TOKEN),
        operatorId: "op-1",
        now: new Date("2026-12-19T10:30:00.000Z"),
      },
      redemptionStore,
      OPERATOR_ZONE
    );
    expect(afternoon.outcome).toBe("redeemed");

    const duplicateAfternoon = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(SNACKS_TOKEN),
        operatorId: "op-2",
        now: new Date("2026-12-19T11:00:00.000Z"),
      },
      redemptionStore,
      OPERATOR_ZONE
    );
    expect(duplicateAfternoon.outcome).toBe("already_redeemed");
    if (duplicateAfternoon.outcome === "already_redeemed") {
      expect(duplicateAfternoon.serving).toBe("REFRESHMENT_SECOND");
    }
  });

  it("uses IST midnight rollover for new entitlements", async () => {
    const { redemptionStore } = store();
    const dayOne = new Date("2026-12-18T18:29:59.000Z");
    const dayTwo = new Date("2026-12-18T18:30:00.000Z");
    const first = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(SNACKS_TOKEN), operatorId: "op-1", now: dayOne },
      redemptionStore,
      OPERATOR_ZONE
    );
    const second = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(SNACKS_TOKEN), operatorId: "op-1", now: dayTwo },
      redemptionStore,
      OPERATOR_ZONE
    );
    expect(istCalendarDate(dayOne)).toBe("2026-12-18");
    expect(istCalendarDate(dayTwo)).toBe("2026-12-19");
    expect(first.outcome).toBe("redeemed");
    expect(second.outcome).toBe("redeemed");
  });

  it("rejects operator zone mismatch without inserting redemption", async () => {
    const token = "wrong-zone-token-abcdefghijklmnopqrstuv";
    let inserts = 0;
    const mismatchStore: FoodRedemptionStore = {
      async findByToken() {
        return {
          id: "c-zone",
          mealType: "LUNCH",
          recipientName: "A",
          designation: null,
          institution: "B",
          recipientZone: "ZONE_2",
        };
      },
      async insertRedemption() {
        inserts += 1;
        return { ok: true };
      },
      async listRedemptionsForDate() {
        return [];
      },
    };
    const result = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(token), operatorId: "op-1", now: new Date() },
      mismatchStore,
      "ZONE_1"
    );
    expect(result.outcome).toBe("wrong_zone");
    expect(inserts).toBe(0);
  });

  it("lets exactly one of two simultaneous scans succeed", async () => {
    const state = store();
    state.hold();
    const now = new Date("2026-12-19T06:00:00.000Z");
    const payload = foodCouponQrPayload(SNACKS_TOKEN);
    const [left, right] = await Promise.all([
      redeemFoodCoupon({ qrPayload: payload, operatorId: "op-1", now }, state.redemptionStore, OPERATOR_ZONE),
      redeemFoodCoupon({ qrPayload: payload, operatorId: "op-2", now }, state.redemptionStore, OPERATOR_ZONE),
    ]);
    const outcomes = [left.outcome, right.outcome].sort();
    expect(outcomes).toEqual(["already_redeemed", "redeemed"]);
    expect(state.rows.size).toBe(1);
  });

  it("preserves QR token compatibility and rejects registration QRs", async () => {
    const { redemptionStore } = store();
    const now = new Date("2026-12-19T04:00:00.000Z");
    expect(
      (await redeemFoodCoupon({ qrPayload: "cu-food-coupon:short", operatorId: "op-1", now }, redemptionStore, OPERATOR_ZONE)).outcome
    ).toBe("invalid");
    expect(
      (await redeemFoodCoupon({ qrPayload: "reg-student-1", operatorId: "op-1", now }, redemptionStore, OPERATOR_ZONE)).outcome
    ).toBe("registration_qr");
  });

  it("lets a current Organizer redeem lunch again after the cooldown with a new scan id", async () => {
    const state = store();
    const coupon = {
      id: "coupon-lunch",
      mealType: "LUNCH" as const,
      recipientName: "Asha Rao",
      designation: "Volunteer",
      institution: "River College",
      recipientZone: OPERATOR_ZONE,
      sourceKind: "employee",
      liveEmployeeDesignation: " Organizer ",
    };
    state.redemptionStore.findByToken = async () => coupon;
    const firstAt = new Date("2026-12-19T04:00:00.000Z");
    const secondAt = new Date(firstAt.getTime() + 20_000);
    const first = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now: firstAt, idempotencyKey: "scan-1" },
      state.redemptionStore,
      OPERATOR_ZONE
    );
    const retry = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now: secondAt, idempotencyKey: "scan-1" },
      state.redemptionStore,
      OPERATOR_ZONE
    );
    const tooSoon = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now: new Date(firstAt.getTime() + 5_000), idempotencyKey: "scan-2" },
      state.redemptionStore,
      OPERATOR_ZONE
    );
    const second = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now: secondAt, idempotencyKey: "scan-2" },
      state.redemptionStore,
      OPERATOR_ZONE
    );
    expect(first.outcome).toBe("redeemed");
    expect(retry.outcome).toBe("redeemed");
    expect(tooSoon.outcome).toBe("organizer_cooldown");
    expect(second.outcome).toBe("redeemed");
    expect(state.rows.size).toBe(2);
  });

  it("counts earlier Organizer redemptions after the designation is no longer Organizer", async () => {
    const state = store();
    const organizer = {
      id: "coupon-lunch",
      mealType: "LUNCH" as const,
      recipientName: "Asha Rao",
      designation: "Organizer",
      institution: "River College",
      recipientZone: OPERATOR_ZONE,
      sourceKind: "employee",
      liveEmployeeDesignation: "Organizer",
    };
    state.redemptionStore.findByToken = async () => organizer;
    const now = new Date("2026-12-19T04:00:00.000Z");
    await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now, idempotencyKey: "once" },
      state.redemptionStore,
      OPERATOR_ZONE
    );
    state.redemptionStore.findByToken = async () => ({
      ...organizer,
      liveEmployeeDesignation: "Volunteer",
    });
    const after = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now: new Date(now.getTime() + 30_000), idempotencyKey: "later" },
      state.redemptionStore,
      OPERATOR_ZONE
    );
    expect(after.outcome).toBe("already_redeemed");
    expect(state.rows.size).toBe(1);
  });
});