import { describe, expect, it } from "vitest";

import { COUPON_REDEMPTION_SERVING_SLOT } from "@/lib/coupons/redemption-serving";
import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import { istCalendarDate } from "@/lib/registration-attendance";
import { redeemFoodCoupon, type FoodRedemptionStore } from "@/lib/server/coupons/redeem";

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
      },
    ],
  ]);
  const rows = new Map<string, { redeemedAt: Date; servingSlot: string }>();
  let inserts = 0;
  const waiting: Array<() => void> = [];
  let holdInserts = false;
  const redemptionStore: FoodRedemptionStore = {
    async findByToken(token) {
      return coupons.get(token) ?? null;
    },
    async insertRedemption(input) {
      const key = `${input.couponId}:${input.redemptionDate}:${input.servingSlot}`;
      if (holdInserts) {
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
          if (waiting.length === 2) waiting.splice(0).forEach((release) => release());
        });
      }
      inserts += 1;
      if (rows.has(key)) return { conflict: true };
      rows.set(key, { redeemedAt: input.redeemedAt, servingSlot: input.servingSlot });
      return { ok: true };
    },
    async listRedemptionsForDate(couponId, redemptionDate) {
      const prefix = `${couponId}:${redemptionDate}:`;
      return [...rows.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([, value]) => ({
          servingSlot: value.servingSlot as (typeof COUPON_REDEMPTION_SERVING_SLOT)[keyof typeof COUPON_REDEMPTION_SERVING_SLOT],
          redeemedAt: value.redeemedAt,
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
      redemptionStore
    );
    const refreshment = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(SNACKS_TOKEN), operatorId: "op-1", now },
      redemptionStore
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
      redemptionStore
    );
    const duplicate = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-2", now: new Date("2026-12-19T12:00:00.000Z") },
      redemptionStore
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
      redemptionStore
    );
    const afternoon = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(SNACKS_TOKEN),
        operatorId: "op-1",
        now: new Date("2026-12-19T10:00:00.000Z"),
      },
      redemptionStore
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
      redemptionStore
    );
    expect(blocked.outcome).toBe("refreshment_blocked_hours");

    const afternoon = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(SNACKS_TOKEN),
        operatorId: "op-1",
        now: new Date("2026-12-19T10:30:00.000Z"),
      },
      redemptionStore
    );
    expect(afternoon.outcome).toBe("redeemed");

    const duplicateAfternoon = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(SNACKS_TOKEN),
        operatorId: "op-2",
        now: new Date("2026-12-19T11:00:00.000Z"),
      },
      redemptionStore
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
      redemptionStore
    );
    const second = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(SNACKS_TOKEN), operatorId: "op-1", now: dayTwo },
      redemptionStore
    );
    expect(istCalendarDate(dayOne)).toBe("2026-12-18");
    expect(istCalendarDate(dayTwo)).toBe("2026-12-19");
    expect(first.outcome).toBe("redeemed");
    expect(second.outcome).toBe("redeemed");
  });

  it("lets exactly one of two simultaneous scans succeed", async () => {
    const state = store();
    state.hold();
    const now = new Date("2026-12-19T06:00:00.000Z");
    const payload = foodCouponQrPayload(SNACKS_TOKEN);
    const [left, right] = await Promise.all([
      redeemFoodCoupon({ qrPayload: payload, operatorId: "op-1", now }, state.redemptionStore),
      redeemFoodCoupon({ qrPayload: payload, operatorId: "op-2", now }, state.redemptionStore),
    ]);
    const outcomes = [left.outcome, right.outcome].sort();
    expect(outcomes).toEqual(["already_redeemed", "redeemed"]);
    expect(state.rows.size).toBe(1);
  });

  it("preserves QR token compatibility and rejects registration QRs", async () => {
    const { redemptionStore } = store();
    const now = new Date("2026-12-19T04:00:00.000Z");
    expect(
      (await redeemFoodCoupon({ qrPayload: "cu-food-coupon:short", operatorId: "op-1", now }, redemptionStore)).outcome
    ).toBe("invalid");
    expect(
      (await redeemFoodCoupon({ qrPayload: "reg-student-1", operatorId: "op-1", now }, redemptionStore)).outcome
    ).toBe("registration_qr");
  });
});