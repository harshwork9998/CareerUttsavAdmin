import { describe, expect, it } from "vitest";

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
  const rows = new Map<string, { redeemedAt: Date }>();
  let inserts = 0;
  const waiting: Array<() => void> = [];
  let holdInserts = false;
  const redemptionStore: FoodRedemptionStore = {
    async findByToken(token) {
      return coupons.get(token) ?? null;
    },
    async insertRedemption(input) {
      const key = `${input.couponId}:${input.redemptionDate}`;
      if (holdInserts) {
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
          if (waiting.length === 2) waiting.splice(0).forEach((release) => release());
        });
      }
      inserts += 1;
      if (rows.has(key)) return { conflict: true };
      rows.set(key, { redeemedAt: input.redeemedAt });
      return { ok: true };
    },
    async findRedemption(couponId, redemptionDate) {
      return rows.get(`${couponId}:${redemptionDate}`) ?? null;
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
  it("redeems lunch and snacks independently on the same day", async () => {
    const { redemptionStore } = store();
    const now = new Date("2026-12-18T18:30:00.000Z");
    const lunch = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now },
      redemptionStore
    );
    const snacks = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(SNACKS_TOKEN), operatorId: "op-1", now },
      redemptionStore
    );
    expect(lunch.outcome).toBe("redeemed");
    expect(snacks.outcome).toBe("redeemed");
    if (lunch.outcome === "redeemed" && snacks.outcome === "redeemed") {
      expect(lunch.meal).toBe("LUNCH");
      expect(snacks.meal).toBe("SNACKS");
      expect(lunch.recipientName).toBe("Asha Rao");
      expect(lunch.designation).toBe("Dean");
      expect(lunch.institution).toBe("River College");
      expect(lunch.redemptionDate).toBe("2026-12-19");
    }
  });

  it("rejects a second lunch redemption on the same IST date and allows the next date", async () => {
    const { redemptionStore, rows } = store();
    const firstAt = new Date("2026-12-18T18:30:00.000Z");
    const first = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now: firstAt },
      redemptionStore
    );
    const duplicate = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-2", now: new Date("2026-12-19T12:00:00.000Z") },
      redemptionStore
    );
    expect(duplicate.outcome).toBe("already_redeemed");
    if (duplicate.outcome === "already_redeemed" && first.outcome === "redeemed") {
      expect(duplicate.redeemedAt).toBe(first.redeemedAt);
    }
    expect(rows.size).toBe(1);
    const nextDay = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now: new Date("2026-12-19T18:30:00.000Z") },
      redemptionStore
    );
    expect(nextDay.outcome).toBe("redeemed");
    if (nextDay.outcome === "redeemed") expect(nextDay.redemptionDate).toBe("2026-12-20");
  });

  it("uses the IST midnight boundary and allows dates outside the event", async () => {
    const { redemptionStore } = store();
    const before = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(LUNCH_TOKEN),
        operatorId: "op-1",
        now: new Date("2026-12-18T18:29:59.000Z"),
      },
      redemptionStore
    );
    const after = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(LUNCH_TOKEN),
        operatorId: "op-1",
        now: new Date("2026-12-18T18:30:00.000Z"),
      },
      redemptionStore
    );
    expect(istCalendarDate(new Date("2026-12-18T18:29:59.000Z"))).toBe("2026-12-18");
    expect(before.outcome).toBe("redeemed");
    expect(after.outcome).toBe("redeemed");
    if (before.outcome === "redeemed" && after.outcome === "redeemed") {
      expect(before.redemptionDate).toBe("2026-12-18");
      expect(after.redemptionDate).toBe("2026-12-19");
    }
    const outside = await redeemFoodCoupon(
      {
        qrPayload: foodCouponQrPayload(SNACKS_TOKEN),
        operatorId: "op-1",
        now: new Date("2026-12-21T04:00:00.000Z"),
      },
      redemptionStore
    );
    expect(outside.outcome).toBe("redeemed");
  });

  it("keeps one daily entitlement when the same coupon is scanned again after a resend", async () => {
    const state = store();
    const now = new Date("2026-12-19T04:00:00.000Z");
    await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now },
      state.redemptionStore
    );
    const again = await redeemFoodCoupon(
      { qrPayload: foodCouponQrPayload(LUNCH_TOKEN), operatorId: "op-1", now },
      state.redemptionStore
    );
    expect(again.outcome).toBe("already_redeemed");
    expect(state.rows.size).toBe(1);
  });

  it("lets exactly one of two simultaneous scans succeed", async () => {
    const state = store();
    state.hold();
    const now = new Date("2026-12-19T04:00:00.000Z");
    const payload = foodCouponQrPayload(LUNCH_TOKEN);
    const [left, right] = await Promise.all([
      redeemFoodCoupon({ qrPayload: payload, operatorId: "op-1", now }, state.redemptionStore),
      redeemFoodCoupon({ qrPayload: payload, operatorId: "op-2", now }, state.redemptionStore),
    ]);
    const outcomes = [left.outcome, right.outcome].sort();
    expect(outcomes).toEqual(["already_redeemed", "redeemed"]);
    expect(state.rows.size).toBe(1);
  });

  it("rejects malformed, unknown, and registration QR codes", async () => {
    const { redemptionStore } = store();
    const now = new Date("2026-12-19T04:00:00.000Z");
    expect(
      (await redeemFoodCoupon({ qrPayload: "cu-food-coupon:short", operatorId: "op-1", now }, redemptionStore)).outcome
    ).toBe("invalid");
    expect(
      (
        await redeemFoodCoupon(
          { qrPayload: foodCouponQrPayload("missing-token-abcdefghijklmnopqrst"), operatorId: "op-1", now },
          redemptionStore
        )
      ).outcome
    ).toBe("unknown");
    expect(
      (await redeemFoodCoupon({ qrPayload: "reg-student-1", operatorId: "op-1", now }, redemptionStore)).outcome
    ).toBe("registration_qr");
    expect(
      (await redeemFoodCoupon({ qrPayload: "CU-BLR-2026-00042", operatorId: "op-1", now }, redemptionStore)).outcome
    ).toBe("registration_qr");
  });
});
