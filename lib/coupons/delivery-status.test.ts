import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { presentMealDelivery, resolveKnownDeliveryStatus } from "@/lib/coupons/delivery-status";

describe("known coupon delivery status", () => {
  it("keeps delivered ahead of a later failed attempt", () => {
    expect(resolveKnownDeliveryStatus("DELIVERED", ["DELIVERED", "FAILED"])).toBe("DELIVERED");
    expect(resolveKnownDeliveryStatus("SENDING", ["DELIVERED", "FAILED"])).toBe("DELIVERED");
    expect(resolveKnownDeliveryStatus("ACCEPTED", ["FAILED"])).toBe("ACCEPTED");
  });

  it("does not treat a failed attempt as better than an accepted one", () => {
    expect(resolveKnownDeliveryStatus("FAILED", ["ACCEPTED", "FAILED"])).toBe("ACCEPTED");
    expect(resolveKnownDeliveryStatus("NOT_SENT", ["FAILED"])).toBe("FAILED");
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
        redeemed: true,
      })
    ).toEqual({
      label: "Delivered",
      className: "bg-emerald-500",
      secondary: "Resend failed",
      error: "This message was not delivered to maintain healthy ecosystem engagement.",
    });
  });

  it("shows redeemed without inventing delivery when the only evidence is a scan", () => {
    expect(
      presentMealDelivery({
        knownStatus: "FAILED",
        latestStatus: "FAILED",
        latestKind: "resend",
        latestError: "This message was not delivered to maintain healthy ecosystem engagement.",
        redeemed: true,
      })
    ).toEqual({
      label: "Redeemed",
      className: "bg-emerald-600",
      secondary: "Last attempt failed",
      error: "This message was not delivered to maintain healthy ecosystem engagement.",
    });
  });

  it("shows failed when there is no delivery and no redemption", () => {
    expect(
      presentMealDelivery({
        knownStatus: "FAILED",
        latestStatus: "FAILED",
        latestKind: "initial",
        latestError: "User's number is part of an experiment",
        redeemed: false,
      })
    ).toEqual({
      label: "Failed",
      className: "bg-rose-500",
      secondary: null,
      error: "User's number is part of an experiment",
    });
  });

  it("shows a confirmed delivery with no secondary failure", () => {
    expect(
      presentMealDelivery({
        knownStatus: "DELIVERED",
        latestStatus: "DELIVERED",
        latestKind: "initial",
        latestError: null,
        redeemed: false,
      }).secondary
    ).toBeNull();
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
