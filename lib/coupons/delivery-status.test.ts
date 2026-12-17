import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  COUPON_DELIVERY_POLL_MS,
  couponDeliveryRefetchInterval,
  couponStatusAfterWebhook,
  metaCouponErrorMeaning,
  presentMealDelivery,
  resolveKnownDeliveryStatus,
  retainVisibleEmployeeSelection,
} from "@/lib/coupons/delivery-status";

describe("known coupon delivery status", () => {
  it("keeps delivered ahead of a later failed attempt", () => {
    expect(resolveKnownDeliveryStatus("DELIVERED", ["DELIVERED", "FAILED"])).toBe("DELIVERED");
    expect(resolveKnownDeliveryStatus("SENDING", ["DELIVERED", "FAILED"])).toBe("DELIVERED");
    expect(resolveKnownDeliveryStatus("ACCEPTED", ["FAILED"])).toBe("FAILED");
  });

  it("lets a later failure replace API acceptance and keeps a newer acceptance", () => {
    expect(resolveKnownDeliveryStatus("ACCEPTED", ["FAILED", "ACCEPTED"])).toBe("FAILED");
    expect(resolveKnownDeliveryStatus("FAILED", ["ACCEPTED", "FAILED"])).toBe("ACCEPTED");
    expect(resolveKnownDeliveryStatus("NOT_SENT", ["FAILED"])).toBe("FAILED");
  });

  it("does not downgrade read or delivered when an older status arrives", () => {
    expect(couponStatusAfterWebhook("DELIVERED", "sent")).toBeNull();
    expect(couponStatusAfterWebhook("READ", "delivered")).toBeNull();
    expect(couponStatusAfterWebhook("READ", "failed")).toBeNull();
    expect(couponStatusAfterWebhook("DELIVERED", "read")).toBe("READ");
    expect(couponStatusAfterWebhook("SENT", "delivered")).toBe("DELIVERED");
    expect(couponStatusAfterWebhook("DELIVERED", "delivered")).toBeNull();
  });
});

describe("meal delivery presentation", () => {
  it("shows delivered with a failed resend beside it", () => {
    expect(
      presentMealDelivery({
        knownStatus: "DELIVERED",
        latestStatus: "FAILED",
        latestKind: "resend",
        latestError: "This message was not delivered to maintain healthy ecosystem engagement.",
      })
    ).toEqual({
      label: "Delivered",
      className: "bg-emerald-600",
      secondary: "Resend failed",
      error: "This message was not delivered to maintain healthy ecosystem engagement.",
      read: false,
    });
  });

  it("shows failed when the only evidence is a scan plus a failed send", () => {
    expect(
      presentMealDelivery({
        knownStatus: "FAILED",
        latestStatus: "FAILED",
        latestKind: "resend",
        latestError: "This message was not delivered to maintain healthy ecosystem engagement.",
      })
    ).toEqual({
      label: "Failed",
      className: "bg-rose-600",
      secondary: null,
      error: "This message was not delivered to maintain healthy ecosystem engagement.",
      read: false,
    });
  });

  it("shows failed when there is no delivery and no redemption", () => {
    expect(
      presentMealDelivery({
        knownStatus: "FAILED",
        latestStatus: "FAILED",
        latestKind: "initial",
        latestError: "User's number is part of an experiment",
      })
    ).toEqual({
      label: "Failed",
      className: "bg-rose-600",
      secondary: null,
      error: "User's number is part of an experiment",
      read: false,
    });
  });

  it("shows a confirmed delivery with no secondary failure", () => {
    expect(
      presentMealDelivery({
        knownStatus: "DELIVERED",
        latestStatus: "DELIVERED",
        latestKind: "initial",
        latestError: null,
      }).secondary
    ).toBeNull();
  });

  it("shows processing, sent, and read without treating acceptance as sent", () => {
    expect(
      presentMealDelivery({
        knownStatus: "ACCEPTED",
        latestStatus: "ACCEPTED",
        latestKind: "initial",
        latestError: null,
      })
    ).toMatchObject({ label: "Processing", className: "bg-amber-500" });
    expect(
      presentMealDelivery({
        knownStatus: "NOT_SENT",
        latestStatus: null,
        latestKind: null,
        latestError: null,
      }).label
    ).toBe("Pending");
    expect(
      presentMealDelivery({
        knownStatus: "SENT",
        latestStatus: "SENT",
        latestKind: "initial",
        latestError: null,
      })
    ).toMatchObject({ label: "Sent", className: "bg-blue-600" });
    expect(
      presentMealDelivery({
        knownStatus: "READ",
        latestStatus: "FAILED",
        latestKind: "resend",
        latestError: "ecosystem engagement",
      })
    ).toMatchObject({
      label: "Read",
      className: "bg-emerald-700",
      secondary: "Resend failed",
      read: true,
      error: "ecosystem engagement",
    });
    expect(
      presentMealDelivery({
        knownStatus: "DELIVERED",
        latestStatus: "ACCEPTED",
        latestKind: "resend",
        latestError: null,
      }).secondary
    ).toBe("Resend processing");
  });
});

describe("Meta coupon error codes", () => {
  it("keeps undeliverable, ecosystem, and experiment codes distinct", () => {
    expect(metaCouponErrorMeaning("131026")).toBe("Message undeliverable.");
    expect(metaCouponErrorMeaning("131049")).toBe("Healthy ecosystem engagement restriction.");
    expect(metaCouponErrorMeaning("130472")).toBe("Marketing experiment.");
    expect(metaCouponErrorMeaning("131026")).not.toContain("ecosystem");
    expect(metaCouponErrorMeaning("131026")).not.toContain("experiment");
    expect(metaCouponErrorMeaning("999999")).toBeNull();
    expect(metaCouponErrorMeaning(null)).toBeNull();
  });
});

describe("coupon screen refresh", () => {
  it("polls only while a meal is processing and pauses when the page is hidden", () => {
    expect(couponDeliveryRefetchInterval(["DELIVERED", "READ"])).toBe(false);
    expect(couponDeliveryRefetchInterval(["ACCEPTED", "DELIVERED"])).toBe(COUPON_DELIVERY_POLL_MS);
    expect(couponDeliveryRefetchInterval(["SENDING"], true)).toBe(false);
  });

  it("keeps employee search, group, and the shared status component in place", () => {
    const source = readFileSync(join(process.cwd(), "features/coupons/coupons-view.tsx"), "utf8");
    expect(source).toContain('queryKey: ["coupon-employees", search, groupView]');
    expect(source).toContain("refetchIntervalInBackground: false");
    expect(source).toContain("<CompactCouponStatus");
  });

  it("keeps the selected employees when the same rows refresh", () => {
    expect(retainVisibleEmployeeSelection(["emp-a", "emp-b"], ["emp-b", "emp-a", "emp-c"])).toEqual([
      "emp-a",
      "emp-b",
    ]);
    expect(retainVisibleEmployeeSelection(["emp-a"], ["emp-b"])).toEqual([]);
  });
});

describe("delivery attempt migration", () => {
  it("copies existing evidence and does not rewrite coupon delivery status", () => {
    const sql = readFileSync(
      join(process.cwd(), "prisma/migrations/20261215170000_coupon_delivery_attempts/migration.sql"),
      "utf8"
    );
    expect(sql).not.toMatch(/SET "deliveryStatus"/);
    expect(sql).not.toMatch(/"deliveredAt"\s*=/);
    expect(sql).toContain('WHERE "deliveryStatus" <> \'NOT_SENT\' OR "metaMessageId" IS NOT NULL');
  });
});
