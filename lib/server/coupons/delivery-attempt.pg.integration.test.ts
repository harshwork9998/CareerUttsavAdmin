/**
 * Delivery-attempt tracking on career_uttsav_batch1_test only.
 * Send and upload are mocked. No WhatsApp request is made.
 */
import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { presentMealDelivery } from "@/lib/coupons/delivery-status";
import type { FoodZone } from "@/lib/coupons/food-zone";
import {
  claimCouponSend,
  confirmCouponClaim,
  markCouponAccepted,
  markCouponFailed,
} from "@/lib/server/coupons/delivery-attempt-store";
import { applyCouponDeliveryStatus } from "@/lib/server/coupons/delivery-webhook";
import type { CouponDispatchDeps } from "@/lib/server/coupons/dispatch";
import { dispatchCouponMessages } from "@/lib/server/coupons/dispatch";
import { issueCouponPairs, type CouponIssueTarget } from "@/lib/server/coupons/issue";
import { employeeIssuanceByMobile } from "@/lib/server/coupons/directory";
import { prisma } from "@/lib/server/prisma";

const testUrl = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();
const databaseUrl = process.env.DATABASE_URL?.trim();

function assertDisposable(url: string | undefined, label: string): void {
  if (!url) throw new Error(`${label} is unset`);
  const parsed = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname.toLowerCase())) {
    throw new Error(`${label} is not loopback`);
  }
  if (parsed.pathname.replace(/^\//, "") !== "career_uttsav_batch1_test") {
    throw new Error(`${label} is not career_uttsav_batch1_test`);
  }
}

if (testUrl) {
  assertDisposable(testUrl, "CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL");
  assertDisposable(databaseUrl, "DATABASE_URL");
}

const describePg = testUrl ? describe : describe.skip;
const EVENT = "evt-001";
const mobiles = new Set<string>();

function target(phone: string, name: string): CouponIssueTarget {
  return {
    name,
    designation: "Dean",
    institution: "River College",
    phone,
    sourceKind: "representative",
  };
}

async function seed(mobile: string, name: string, tokenPrefix: string) {
  mobiles.add(mobile);
  await prisma.couponRecipient.deleteMany({
    where: { eventId: EVENT, mobileLast10: mobile },
  });
  await prisma.couponRecipient.create({
    data: {
      id: randomUUID(),
      eventId: EVENT,
      mobileLast10: mobile,
      recipientName: name,
      institution: "River College",
      sourceKind: "representative",
      foodZone: "ZONE_1",
      coupons: {
        create: [
          { id: randomUUID(), mealType: "LUNCH", token: `${tokenPrefix}-lunch`, deliveryStatus: "NOT_SENT" },
          { id: randomUUID(), mealType: "SNACKS", token: `${tokenPrefix}-snacks`, deliveryStatus: "NOT_SENT" },
        ],
      },
    },
  });
}

function deps(options?: { fail?: boolean; messageIds?: Map<string, string> }): CouponDispatchDeps {
  return {
    now: () => new Date("2026-12-15T08:00:00.000Z"),
    issue: issueCouponPairs,
    async loadRecipient(eventId, mobileLast10) {
      const row = await prisma.couponRecipient.findUnique({
        where: { eventId_mobileLast10: { eventId, mobileLast10 } },
        include: { coupons: true },
      });
      if (!row) return null;
      return {
        mobileLast10: row.mobileLast10,
        recipientName: row.recipientName,
        designation: row.designation,
        institution: row.institution,
        foodZone: row.foodZone as FoodZone,
        coupons: row.coupons.map((coupon) => ({
          id: coupon.id,
          mealType: coupon.mealType,
          token: coupon.token,
          deliveryStatus: coupon.deliveryStatus,
          dispatchKind: coupon.dispatchKind,
          sendClaimedAt: coupon.sendClaimedAt,
          revokedAt: coupon.revokedAt,
        })),
      };
    },
    claim: claimCouponSend,
    confirmClaim: confirmCouponClaim,
    markAccepted: markCouponAccepted,
    markFailed: markCouponFailed,
    async render() {
      return Buffer.from("png");
    },
    async upload() {
      return { ok: true, mediaId: "media-mock" };
    },
    async send(input) {
      if (options?.fail) return { ok: false, error: "meta_rejected" };
      const messageId = `wamid-${randomUUID()}`;
      options?.messageIds?.set(input.couponType, messageId);
      return { ok: true, messageId };
    },
  };
}

async function lunchOf(mobile: string) {
  return prisma.coupon.findFirstOrThrow({
    where: { recipient: { eventId: EVENT, mobileLast10: mobile }, mealType: "LUNCH" },
    include: { attempts: { orderBy: { createdAt: "asc" } } },
  });
}

describePg("coupon delivery attempts", () => {
  afterAll(async () => {
    if (!testUrl) return;
    await prisma.couponRecipient.deleteMany({
      where: { eventId: EVENT, mobileLast10: { in: [...mobiles] } },
    });
  });

  it("records a successful initial send without treating acceptance as delivery", async () => {
    const mobile = "9000001101";
    await seed(mobile, "Initial Success", "tok-1101");
    const ids = new Map<string, string>();
    const result = await dispatchCouponMessages([target(mobile, "Initial Success")], "send", EVENT, deps({ messageIds: ids }));
    expect(result.results[0]?.meals.map((meal) => meal.action)).toEqual(["sent", "sent"]);
    const lunch = await lunchOf(mobile);
    expect(lunch.token).toBe("tok-1101-lunch");
    expect(lunch.deliveryStatus).toBe("ACCEPTED");
    expect(lunch.deliveredAt).toBeNull();
    expect(lunch.sendInFlight).toBe(false);
    expect(lunch.attempts).toHaveLength(1);
    expect(lunch.attempts[0]?.status).toBe("ACCEPTED");
    expect(lunch.attempts[0]?.metaMessageId).toBe(ids.get("lunch"));
    expect(lunch.metaMessageId).toBe(ids.get("lunch"));
  });

  it("records a failed initial send and keeps the token", async () => {
    const mobile = "9000001102";
    await seed(mobile, "Initial Failure", "tok-1102");
    const result = await dispatchCouponMessages(
      [target(mobile, "Initial Failure")],
      "send",
      EVENT,
      deps({ fail: true })
    );
    expect(result.results[0]?.meals.every((meal) => meal.action === "failed")).toBe(true);
    const lunch = await lunchOf(mobile);
    expect(lunch.token).toBe("tok-1102-lunch");
    expect(lunch.deliveryStatus).toBe("FAILED");
    expect(lunch.deliveredAt).toBeNull();
    expect(lunch.attempts).toHaveLength(1);
    expect(lunch.attempts[0]?.status).toBe("FAILED");
    expect(lunch.attempts[0]?.lastError).toBe("meta_rejected");
  });

  it("keeps delivered evidence when a later resend fails", async () => {
    const mobile = "9000001103";
    await seed(mobile, "Resend Fail", "tok-1103");
    const first = new Map<string, string>();
    await dispatchCouponMessages([target(mobile, "Resend Fail")], "send", EVENT, deps({ messageIds: first }));
    const deliveredAt = new Date("2026-12-01T10:00:00.000Z");
    await applyCouponDeliveryStatus({ messageId: first.get("lunch")!, status: "delivered", timestamp: "1" });
    await prisma.coupon.updateMany({
      where: { metaMessageId: first.get("lunch")! },
      data: { deliveredAt },
    });
    await prisma.couponDeliveryAttempt.updateMany({
      where: { metaMessageId: first.get("lunch")! },
      data: { deliveredAt },
    });
    const before = await lunchOf(mobile);
    const second = new Map<string, string>();
    const resent = await dispatchCouponMessages(
      [target(mobile, "Resend Fail")],
      "resend",
      EVENT,
      deps({ fail: true })
    );
    expect(resent.results[0]?.meals.find((meal) => meal.meal === "lunch")?.action).toBe("failed");
    const lunch = await lunchOf(mobile);
    expect(lunch.token).toBe(before.token);
    expect(lunch.deliveryStatus).toBe("DELIVERED");
    expect(lunch.deliveredAt?.toISOString()).toBe(deliveredAt.toISOString());
    expect(lunch.attempts.map((attempt) => attempt.status)).toEqual(["DELIVERED", "FAILED"]);
    expect(lunch.lastError).toBe("meta_rejected");
    expect(second.size).toBe(0);
  });

  it("keeps delivered evidence when a resend is accepted and then its webhook fails", async () => {
    const mobile = "9000001104";
    await seed(mobile, "Resend Webhook", "tok-1104");
    const first = new Map<string, string>();
    await dispatchCouponMessages([target(mobile, "Resend Webhook")], "send", EVENT, deps({ messageIds: first }));
    await applyCouponDeliveryStatus({ messageId: first.get("lunch")!, status: "delivered" });
    const delivered = await lunchOf(mobile);
    const second = new Map<string, string>();
    await dispatchCouponMessages(
      [target(mobile, "Resend Webhook")],
      "resend",
      EVENT,
      deps({ messageIds: second })
    );
    await applyCouponDeliveryStatus({
      messageId: second.get("lunch")!,
      status: "failed",
      deliveryErrors: [{ deliveryErrorMessage: "ecosystem engagement" }],
    });
    const lunch = await lunchOf(mobile);
    expect(lunch.token).toBe(delivered.token);
    expect(lunch.deliveryStatus).toBe("DELIVERED");
    expect(lunch.deliveredAt?.toISOString()).toBe(delivered.deliveredAt?.toISOString());
    const attempts = lunch.attempts;
    expect(attempts[0]?.status).toBe("DELIVERED");
    expect(attempts[0]?.metaMessageId).toBe(first.get("lunch"));
    expect(attempts[1]?.status).toBe("FAILED");
    expect(attempts[1]?.metaMessageId).toBe(second.get("lunch"));
    expect(lunch.metaMessageId).toBe(second.get("lunch"));
  });

  it("ignores a duplicate delivered webhook and a delayed failure for an older message", async () => {
    const mobile = "9000001105";
    await seed(mobile, "Delayed Webhook", "tok-1105");
    const first = new Map<string, string>();
    await dispatchCouponMessages([target(mobile, "Delayed Webhook")], "send", EVENT, deps({ messageIds: first }));
    await applyCouponDeliveryStatus({ messageId: first.get("lunch")!, status: "delivered" });
    const once = await lunchOf(mobile);
    await applyCouponDeliveryStatus({ messageId: first.get("lunch")!, status: "delivered" });
    const twice = await lunchOf(mobile);
    expect(twice.deliveredAt?.toISOString()).toBe(once.deliveredAt?.toISOString());
    expect(twice.attempts).toHaveLength(1);
    const second = new Map<string, string>();
    await dispatchCouponMessages(
      [target(mobile, "Delayed Webhook")],
      "resend",
      EVENT,
      deps({ messageIds: second })
    );
    await applyCouponDeliveryStatus({ messageId: second.get("lunch")!, status: "delivered" });
    await applyCouponDeliveryStatus({
      messageId: first.get("lunch")!,
      status: "failed",
      deliveryErrors: [{ deliveryErrorMessage: "late failure" }],
    });
    const lunch = await lunchOf(mobile);
    expect(lunch.deliveryStatus).toBe("DELIVERED");
    expect(lunch.attempts.find((attempt) => attempt.metaMessageId === first.get("lunch"))?.status).toBe("DELIVERED");
    expect(lunch.attempts.find((attempt) => attempt.metaMessageId === second.get("lunch"))?.status).toBe("DELIVERED");
    expect(lunch.attempts.find((attempt) => attempt.metaMessageId === first.get("lunch"))?.lastError).toBeNull();
  });

  it("ends on delivered when delivered and failed webhooks race", async () => {
    const mobile = "9000001106";
    await seed(mobile, "Race", "tok-1106");
    const ids = new Map<string, string>();
    await dispatchCouponMessages([target(mobile, "Race")], "send", EVENT, deps({ messageIds: ids }));
    const messageId = ids.get("lunch")!;
    await Promise.all([
      applyCouponDeliveryStatus({ messageId, status: "delivered" }),
      applyCouponDeliveryStatus({
        messageId,
        status: "failed",
        deliveryErrors: [{ deliveryErrorMessage: "race failure" }],
      }),
    ]);
    const lunch = await lunchOf(mobile);
    expect(lunch.deliveryStatus).toBe("DELIVERED");
    expect(lunch.deliveredAt).not.toBeNull();
    expect(lunch.attempts).toHaveLength(1);
    expect(lunch.attempts[0]?.status).toBe("DELIVERED");
  });

  it("upgrades a failed attempt when the delivered webhook arrives second", async () => {
    const mobile = "9000001107";
    await seed(mobile, "Failed Then Delivered", "tok-1107");
    const ids = new Map<string, string>();
    await dispatchCouponMessages([target(mobile, "Failed Then Delivered")], "send", EVENT, deps({ messageIds: ids }));
    const messageId = ids.get("lunch")!;
    await applyCouponDeliveryStatus({
      messageId,
      status: "failed",
      deliveryErrors: [{ deliveryErrorMessage: "temporary" }],
    });
    await applyCouponDeliveryStatus({ messageId, status: "delivered" });
    const lunch = await lunchOf(mobile);
    expect(lunch.deliveryStatus).toBe("DELIVERED");
    expect(lunch.attempts[0]?.status).toBe("DELIVERED");
    expect(lunch.token).toBe("tok-1107-lunch");
  });

  it("allows a manual resend of a failed coupon without a new token", async () => {
    const mobile = "9000001108";
    await seed(mobile, "Retry Failed", "tok-1108");
    await dispatchCouponMessages([target(mobile, "Retry Failed")], "send", EVENT, deps({ fail: true }));
    const ids = new Map<string, string>();
    const resent = await dispatchCouponMessages(
      [target(mobile, "Retry Failed")],
      "resend",
      EVENT,
      deps({ messageIds: ids })
    );
    expect(resent.results[0]?.meals.find((meal) => meal.meal === "lunch")?.action).toBe("sent");
    const lunch = await lunchOf(mobile);
    expect(lunch.token).toBe("tok-1108-lunch");
    expect(lunch.deliveryStatus).toBe("ACCEPTED");
    expect(lunch.deliveredAt).toBeNull();
    expect(lunch.attempts.map((attempt) => attempt.status)).toEqual(["FAILED", "ACCEPTED"]);
  });

  it("shows redeemed and failed historical rows without inventing a delivery time", async () => {
    const harsh = "9000000908";
    const swayam = "9000008901";
    const delivered = "9000002201";
    await seed(harsh, "Harsh", "tok-0908");
    await seed(swayam, "Swayam", "tok-8901");
    await seed(delivered, "Delivered Row", "tok-2201");
    const harshLunch = await lunchOf(harsh);
    const swayamLunch = await lunchOf(swayam);
    const deliveredLunch = await lunchOf(delivered);
    const acceptedAt = new Date("2026-12-15T05:21:26.429Z");
    const failedAt = new Date("2026-12-15T05:21:37.659Z");
    const error = "This message was not delivered to maintain healthy ecosystem engagement.";
    await prisma.coupon.update({
      where: { id: harshLunch.id },
      data: {
        deliveryStatus: "FAILED",
        dispatchKind: "resend",
        metaMessageId: `wamid-harsh-${harshLunch.id}`,
        acceptedAt,
        failedAt,
        lastError: error,
        deliveredAt: null,
      },
    });
    await prisma.couponDeliveryAttempt.create({
      data: {
        id: randomUUID(),
        couponId: harshLunch.id,
        metaMessageId: `wamid-harsh-${harshLunch.id}`,
        dispatchKind: "resend",
        status: "FAILED",
        acceptedAt,
        failedAt,
        lastError: error,
      },
    });
    await prisma.couponRedemption.create({
      data: {
        id: randomUUID(),
        couponId: harshLunch.id,
        redeemedOn: new Date("2026-11-30"),
        redeemedAt: new Date("2026-11-30T06:54:54.060Z"),
        servingSlot: "LUNCH",
      },
    });
    await prisma.coupon.update({
      where: { id: swayamLunch.id },
      data: {
        deliveryStatus: "FAILED",
        dispatchKind: "initial",
        metaMessageId: `wamid-swayam-${swayamLunch.id}`,
        lastError: "User's number is part of an experiment",
        deliveredAt: null,
        failedAt: new Date("2026-12-07T11:45:31.208Z"),
      },
    });
    await prisma.couponDeliveryAttempt.create({
      data: {
        id: randomUUID(),
        couponId: swayamLunch.id,
        metaMessageId: `wamid-swayam-${swayamLunch.id}`,
        dispatchKind: "initial",
        status: "FAILED",
        lastError: "User's number is part of an experiment",
        failedAt: new Date("2026-12-07T11:45:31.208Z"),
      },
    });
    const deliveredAt = new Date("2026-12-02T09:00:00.000Z");
    await prisma.coupon.update({
      where: { id: deliveredLunch.id },
      data: { deliveryStatus: "DELIVERED", dispatchKind: "initial", deliveredAt, lastError: null },
    });
    await prisma.couponDeliveryAttempt.create({
      data: {
        id: randomUUID(),
        couponId: deliveredLunch.id,
        dispatchKind: "initial",
        status: "DELIVERED",
        deliveredAt,
      },
    });

    const cards = await employeeIssuanceByMobile(EVENT);
    const harshView = cards.get(harsh);
    const swayamView = cards.get(swayam);
    const deliveredView = cards.get(delivered);
    expect(
      presentMealDelivery({
        knownStatus: harshView!.lunchStatus,
        latestStatus: harshView!.lunchLatestStatus ?? null,
        latestKind: harshView!.lunchLatestKind ?? null,
        latestError: harshView!.lunchLatestError ?? null,
      })
    ).toMatchObject({ label: "Failed", secondary: null });
    expect(
      presentMealDelivery({
        knownStatus: swayamView!.lunchStatus,
        latestStatus: swayamView!.lunchLatestStatus ?? null,
        latestKind: swayamView!.lunchLatestKind ?? null,
        latestError: swayamView!.lunchLatestError ?? null,
      })
    ).toMatchObject({ label: "Failed", secondary: null });
    expect(
      presentMealDelivery({
        knownStatus: deliveredView!.lunchStatus,
        latestStatus: deliveredView!.lunchLatestStatus ?? null,
        latestKind: deliveredView!.lunchLatestKind ?? null,
        latestError: deliveredView!.lunchLatestError ?? null,
      })
    ).toMatchObject({ label: "Delivered", secondary: null });
    expect((await lunchOf(harsh)).deliveredAt).toBeNull();
    expect((await lunchOf(harsh)).deliveryStatus).toBe("FAILED");
    expect(harshView?.redemptions.some((row) => row.meal === "LUNCH")).toBe(true);
    expect((await lunchOf(swayam)).deliveryStatus).toBe("FAILED");
    expect((await lunchOf(delivered)).deliveryStatus).toBe("DELIVERED");
  });

  it("keeps lunch and snacks independent and records sent, delivered, read, and failure codes", async () => {
    const mobile = "9000001110";
    await seed(mobile, "Status Ladder", "tok-1110");
    const ids = new Map<string, string>();
    await dispatchCouponMessages([target(mobile, "Status Ladder")], "send", EVENT, deps({ messageIds: ids }));
    const lunchId = ids.get("lunch")!;
    const snacksId = ids.get("snacks")!;
    await applyCouponDeliveryStatus({ messageId: lunchId, status: "sent", timestamp: "1760000000" });
    let lunch = await lunchOf(mobile);
    expect(lunch.deliveryStatus).toBe("SENT");
    expect(lunch.token).toBe("tok-1110-lunch");
    const snacks = await prisma.coupon.findFirstOrThrow({
      where: { recipient: { eventId: EVENT, mobileLast10: mobile }, mealType: "SNACKS" },
    });
    expect(snacks.deliveryStatus).toBe("ACCEPTED");
    expect(snacks.token).toBe("tok-1110-snacks");
    await applyCouponDeliveryStatus({ messageId: lunchId, status: "sent", timestamp: "1760000001" });
    await applyCouponDeliveryStatus({ messageId: lunchId, status: "delivered", timestamp: "1760000002" });
    await applyCouponDeliveryStatus({ messageId: lunchId, status: "sent", timestamp: "1760000000" });
    lunch = await lunchOf(mobile);
    expect(lunch.deliveryStatus).toBe("DELIVERED");
    expect(lunch.sentAt).not.toBeNull();
    const deliveredAt = lunch.deliveredAt?.toISOString();
    await applyCouponDeliveryStatus({ messageId: lunchId, status: "read", timestamp: "1760000003" });
    await applyCouponDeliveryStatus({ messageId: lunchId, status: "delivered", timestamp: "1760000002" });
    lunch = await lunchOf(mobile);
    expect(lunch.deliveryStatus).toBe("READ");
    expect(lunch.readAt).not.toBeNull();
    expect(lunch.deliveredAt?.toISOString()).toBe(deliveredAt);
    expect(lunch.token).toBe("tok-1110-lunch");
    const second = new Map<string, string>();
    await dispatchCouponMessages(
      [target(mobile, "Status Ladder")],
      "resend",
      EVENT,
      deps({ messageIds: second })
    );
    await applyCouponDeliveryStatus({
      messageId: second.get("lunch")!,
      status: "failed",
      deliveryErrors: [{ deliveryErrorCode: 131026, deliveryErrorMessage: "Message undeliverable" }],
    });
    lunch = await lunchOf(mobile);
    expect(lunch.deliveryStatus).toBe("READ");
    expect(lunch.readAt).not.toBeNull();
    expect(lunch.token).toBe("tok-1110-lunch");
    const failed = lunch.attempts.find((attempt) => attempt.metaMessageId === second.get("lunch"));
    expect(failed?.status).toBe("FAILED");
    expect(failed?.metaErrorCode).toBe("131026");
    expect(failed?.lastError).toBe("Message undeliverable");
    expect(await prisma.coupon.findFirstOrThrow({
      where: { recipient: { eventId: EVENT, mobileLast10: mobile }, mealType: "SNACKS" },
    })).toMatchObject({ deliveryStatus: "ACCEPTED", token: "tok-1110-snacks" });
  });

  it("applies a sent webhook that arrives while the message id is being saved", async () => {
    const mobile = "9000001111";
    await seed(mobile, "Webhook Race", "tok-1111");
    const issued = await issueCouponPairs(EVENT, [target(mobile, "Webhook Race")]);
    const recipient = await prisma.couponRecipient.findUniqueOrThrow({
      where: { eventId_mobileLast10: { eventId: EVENT, mobileLast10: mobile } },
      include: { coupons: true },
    });
    const lunch = recipient.coupons.find((coupon) => coupon.mealType === "LUNCH");
    expect(lunch?.token).toBe("tok-1111-lunch");
    expect(issued.issued[0]?.mobileLast10).toBe(mobile);
    const now = new Date();
    const claimed = await claimCouponSend({
      couponId: lunch!.id,
      mode: "send",
      now,
      staleBefore: new Date(now.getTime() - 60_000),
      dispatchKind: "initial",
    });
    expect(claimed).toBe(true);
    const messageId = `wamid-race-${lunch!.id}`;
    const pending = applyCouponDeliveryStatus({
      messageId,
      status: "sent",
      timestamp: "1760000100",
      recipientId: `91${mobile}`,
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(await markCouponAccepted(lunch!.id, messageId, new Date(), now)).toBe(true);
    expect(await pending).toBe(true);
    const saved = await lunchOf(mobile);
    expect(saved.token).toBe("tok-1111-lunch");
    expect(saved.attempts.some((attempt) => attempt.metaMessageId === messageId && attempt.status === "SENT")).toBe(true);
    expect(saved.deliveryStatus).toBe("SENT");
  });

  it("does not delay an unmatched status for a different recipient", async () => {
    const mobile = "9000001112";
    await seed(mobile, "Webhook Other", "tok-1112");
    await issueCouponPairs(EVENT, [target(mobile, "Webhook Other")]);
    const recipient = await prisma.couponRecipient.findUniqueOrThrow({
      where: { eventId_mobileLast10: { eventId: EVENT, mobileLast10: mobile } },
      include: { coupons: true },
    });
    const lunch = recipient.coupons.find((coupon) => coupon.mealType === "LUNCH");
    const now = new Date();
    expect(
      await claimCouponSend({
        couponId: lunch!.id,
        mode: "send",
        now,
        staleBefore: new Date(now.getTime() - 60_000),
        dispatchKind: "initial",
      })
    ).toBe(true);
    const started = Date.now();
    const applied = await applyCouponDeliveryStatus({
      messageId: "wamid-unrelated-status",
      status: "delivered",
      timestamp: "1760000200",
      recipientId: "919111111111",
    });
    expect(applied).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
    const saved = await lunchOf(mobile);
    expect(saved.deliveryStatus).toBe("SENDING");
    expect(saved.token).toBe("tok-1112-lunch");
  });
});
