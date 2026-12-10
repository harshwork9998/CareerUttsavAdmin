import { describe, expect, it } from "vitest";

import {
  COUPON_IDENTITY_LIMITATIONS,
  FOOD_COUPON_WHATSAPP_DELIVERY_AVAILABLE,
  FOOD_COUPON_WHATSAPP_TEMPLATE,
  foodCouponQrPayload,
  isFoodCouponQrPayload,
  LUNCH_COUPON_WHATSAPP_TEMPLATE,
  REFRESHMENT_COUPON_WHATSAPP_TEMPLATE,
} from "@/lib/coupons/food-coupon";
import { eventPassQrPayload } from "@/lib/server/whatsapp/event-pass";
import {
  issueCouponPairs,
  type CouponIssueStore,
  type IssuedCouponPair,
} from "@/lib/server/coupons/issue";

function memoryStore() {
  const rows = new Map<
    string,
    {
      id: string;
      eventId: string;
      mobileLast10: string;
      recipientName: string;
      designation: string | null;
      institution: string;
      sourceKind: string;
      sourceEmployeeId: string | null;
      coupons: {
        mealType: "LUNCH" | "SNACKS";
        token: string;
        deliveryStatus: "NOT_SENT";
        revokedAt: Date | null;
      }[];
    }
  >();
  let inserts = 0;
  const store: CouponIssueStore = {
    async findByMobile(eventId, mobileLast10) {
      return rows.get(`${eventId}:${mobileLast10}`) ?? null;
    },
    async insertRecipient(input) {
      inserts += 1;
      const key = `${input.eventId}:${input.mobileLast10}`;
      if (rows.has(key)) return { conflict: true };
      const row = {
        id: input.id,
        eventId: input.eventId,
        mobileLast10: input.mobileLast10,
        recipientName: input.recipientName,
        designation: input.designation,
        institution: input.institution,
        sourceKind: input.sourceKind,
        sourceEmployeeId: input.sourceEmployeeId,
        coupons: [
          {
            mealType: "LUNCH" as const,
            token: input.lunchToken,
            deliveryStatus: "NOT_SENT" as const,
            revokedAt: null,
          },
          {
            mealType: "SNACKS" as const,
            token: input.snacksToken,
            deliveryStatus: "NOT_SENT" as const,
            revokedAt: null,
          },
        ],
      };
      rows.set(key, row);
      return row;
    },
  };
  return { rows, store, insertCount: () => inserts };
}

describe("coupon issuance identity", () => {
  it("issues one lunch token and one snacks token for equivalent mobile formats", async () => {
    const { store } = memoryStore();
    const first = await issueCouponPairs(
      "evt-001",
      [
        {
          name: "Asha Rao",
          designation: "Dean",
          institution: "River College",
          phone: "+91 98765 43210",
          sourceKind: "representative",
          sourcePartnerId: "partner-1",
        },
      ],
      store
    );
    const second = await issueCouponPairs(
      "evt-001",
      [
        {
          name: "Asha Edited",
          designation: "Principal",
          institution: "Hill University",
          phone: "09876543210",
          sourceKind: "employee",
          sourceEmployeeId: "employee-1",
        },
      ],
      store
    );
    const original = first.issued[0] as IssuedCouponPair;
    const reused = second.issued[0] as IssuedCouponPair;
    expect(original.lunchToken).not.toBe(original.snacksToken);
    expect(reused.lunchToken).toBe(original.lunchToken);
    expect(reused.snacksToken).toBe(original.snacksToken);
    expect(reused.created).toBe(false);
    expect(reused.recipientName).toBe("Asha Rao");
    expect(reused.institution).toBe("River College");
    expect(reused.designation).toBe("Dean");
    expect(reused.deliveryStatus).toBe("NOT_SENT");
    expect(first.issued).toHaveLength(1);
    expect(second.issued).toHaveLength(1);
  });

  it("reuses the pair when the same people are submitted in another order", async () => {
    const { store, insertCount } = memoryStore();
    const people = [
      {
        name: "Asha",
        designation: "Dean",
        institution: "River College",
        phone: "9876543210",
        sourceKind: "representative" as const,
      },
      {
        name: "Bala",
        designation: "Rep",
        institution: "River College",
        phone: "9123456780",
        sourceKind: "representative" as const,
      },
    ];
    const first = await issueCouponPairs("evt-001", people, store);
    const second = await issueCouponPairs("evt-001", [...people].reverse(), store);
    expect(insertCount()).toBe(2);
    expect(second.issued.map((pair) => pair.lunchToken).sort()).toEqual(
      first.issued.map((pair) => pair.lunchToken).sort()
    );
    expect(second.issued.every((pair) => pair.reused)).toBe(true);
  });

  it("keeps the first pair when a later request uses a different mobile number", async () => {
    const { rows, store } = memoryStore();
    const first = await issueCouponPairs(
      "evt-001",
      [
        {
          name: "Asha",
          institution: "River College",
          phone: "9876543210",
          sourceKind: "representative",
        },
      ],
      store
    );
    const next = await issueCouponPairs(
      "evt-001",
      [
        {
          name: "Asha",
          institution: "River College",
          phone: "9123456780",
          sourceKind: "representative",
        },
      ],
      store
    );
    expect(rows.get("evt-001:9876543210")?.coupons[0]?.token).toBe(first.issued[0]?.lunchToken);
    expect(next.issued[0]?.mobileLast10).toBe("9123456780");
    expect(next.issued[0]?.lunchToken).not.toBe(first.issued[0]?.lunchToken);
    expect(rows.size).toBe(2);
  });

  it("reloads the winning pair when two issuances conflict", async () => {
    let stored: Awaited<ReturnType<CouponIssueStore["findByMobile"]>> = null;
    let inserts = 0;
    const waiting: Array<() => void> = [];
    const store: CouponIssueStore = {
      async findByMobile() {
        if (inserts === 0) {
          await new Promise<void>((resolve) => {
            waiting.push(resolve);
            if (waiting.length === 2) {
              waiting.splice(0).forEach((release) => release());
            }
          });
        }
        return stored;
      },
      async insertRecipient(input) {
        inserts += 1;
        if (inserts > 1) return { conflict: true };
        stored = {
          id: input.id,
          eventId: input.eventId,
          mobileLast10: input.mobileLast10,
          recipientName: input.recipientName,
          designation: input.designation,
          institution: input.institution,
          sourceKind: input.sourceKind,
          sourceEmployeeId: input.sourceEmployeeId,
          coupons: [
            {
              mealType: "LUNCH",
              token: input.lunchToken,
              deliveryStatus: "NOT_SENT",
              revokedAt: null,
            },
            {
              mealType: "SNACKS",
              token: input.snacksToken,
              deliveryStatus: "NOT_SENT",
              revokedAt: null,
            },
          ],
        };
        return stored;
      },
    };
    const target = {
      name: "Asha",
      institution: "River College",
      phone: "9876543210",
      sourceKind: "representative" as const,
    };
    const [left, right] = await Promise.all([
      issueCouponPairs("evt-001", [target], store),
      issueCouponPairs("evt-001", [{ ...target, name: "Other" }], store),
    ]);
    expect(left.issued[0]?.lunchToken).toBe(right.issued[0]?.lunchToken);
    expect(left.issued[0]?.snacksToken).toBe(right.issued[0]?.snacksToken);
    expect([left.issued[0]?.created, right.issued[0]?.created].filter(Boolean)).toHaveLength(1);
    expect(inserts).toBe(2);
  });

  it("keeps food QR payloads distinct from registration entry payloads", () => {
    const token = "abcdefghijklmnopqrstuvwxyz012345";
    const payload = foodCouponQrPayload(token);
    expect(isFoodCouponQrPayload(payload)).toBe(true);
    expect(payload).not.toBe(eventPassQrPayload("reg-student-1"));
    expect(isFoodCouponQrPayload(eventPassQrPayload("reg-student-1"))).toBe(false);
    expect(FOOD_COUPON_WHATSAPP_DELIVERY_AVAILABLE).toBe(true);
    expect(FOOD_COUPON_WHATSAPP_TEMPLATE.language).toBe("en");
    expect(FOOD_COUPON_WHATSAPP_TEMPLATE.couponTypeValues).toEqual(["lunch", "snacks"]);
    expect(FOOD_COUPON_WHATSAPP_TEMPLATE.name).toBe("career_uttsav_food_coupons");
    expect(LUNCH_COUPON_WHATSAPP_TEMPLATE.name).toBe("career_uttsav_lunch_coupon");
    expect(REFRESHMENT_COUPON_WHATSAPP_TEMPLATE.name).toBe("career_uttsav_refreshment_coupon");
    expect(COUPON_IDENTITY_LIMITATIONS.some((line) => line.includes("does not move"))).toBe(true);
  });
});
