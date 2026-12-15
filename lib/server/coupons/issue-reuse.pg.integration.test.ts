/**
 * Issuance reuse on career_uttsav_batch1_test only.
 * Fixtures are the post-migration shape of pre-zone recipients: existing lunch
 * and refreshment rows, original tokens, and a backfilled food zone.
 */
import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import type { CouponDispatchDeps } from "@/lib/server/coupons/dispatch";
import { dispatchCouponMessages } from "@/lib/server/coupons/dispatch";
import { issueCouponPairs, type CouponIssueTarget } from "@/lib/server/coupons/issue";
import { replyToFoodCouponKeyword } from "@/lib/server/coupons/retrieve";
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

function target(phone: string, name = "Asha Rao"): CouponIssueTarget {
  return {
    name,
    designation: "Dean",
    institution: "River College",
    phone,
    sourceKind: "representative",
    sourcePartnerId: "partner-reuse",
  };
}

async function seedRecipient(input: {
  mobile: string;
  name?: string;
  zone?: "ZONE_1" | "ZONE_2";
  coupons?: Array<{ mealType: "LUNCH" | "SNACKS"; token: string; revokedAt?: Date | null }>;
}) {
  mobiles.add(input.mobile);
  await prisma.couponRecipient.deleteMany({
    where: { eventId: EVENT, mobileLast10: input.mobile },
  });
  await prisma.couponRecipient.create({
    data: {
      id: randomUUID(),
      eventId: EVENT,
      mobileLast10: input.mobile,
      recipientName: input.name ?? "Asha Rao",
      institution: "River College",
      sourceKind: "representative",
      foodZone: input.zone ?? "ZONE_1",
      coupons: input.coupons
        ? {
            create: input.coupons.map((coupon) => ({
              id: randomUUID(),
              mealType: coupon.mealType,
              token: coupon.token,
              deliveryStatus: "NOT_SENT",
              revokedAt: coupon.revokedAt ?? null,
            })),
          }
        : undefined,
    },
  });
}

function mockedDispatchDeps(): CouponDispatchDeps & { rendered: string[] } {
  const rendered: string[] = [];
  return {
    rendered,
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
        foodZone: row.foodZone,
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
    async claim(input) {
      const allowed = input.mode === "resend" ? ["ACCEPTED", "DELIVERED", "SENT", "FAILED"] : ["NOT_SENT", "FAILED"];
      const updated = await prisma.coupon.updateMany({
        where: {
          id: input.couponId,
          OR: [
            { deliveryStatus: { in: allowed as ("NOT_SENT" | "FAILED" | "ACCEPTED" | "DELIVERED" | "SENT")[] } },
            { deliveryStatus: "SENDING", sendClaimedAt: { lt: input.staleBefore } },
          ],
        },
        data: {
          deliveryStatus: "SENDING",
          sendClaimedAt: input.now,
          dispatchKind: input.dispatchKind,
          lastError: null,
        },
      });
      return updated.count === 1;
    },
    async confirmClaim(input) {
      const updated = await prisma.coupon.updateMany({
        where: { id: input.couponId, deliveryStatus: "SENDING", sendClaimedAt: input.claimedAt },
        data: { sendClaimedAt: input.now },
      });
      return updated.count === 1 ? input.now : null;
    },
    async markAccepted(couponId, messageId, now, claimedAt) {
      const updated = await prisma.coupon.updateMany({
        where: { id: couponId, deliveryStatus: "SENDING", sendClaimedAt: claimedAt },
        data: {
          deliveryStatus: "ACCEPTED",
          metaMessageId: messageId,
          acceptedAt: now,
          failedAt: null,
          lastError: null,
        },
      });
      return updated.count === 1;
    },
    async markFailed(couponId, error, now, claimedAt) {
      const updated = await prisma.coupon.updateMany({
        where: { id: couponId, deliveryStatus: "SENDING", sendClaimedAt: claimedAt },
        data: { deliveryStatus: "FAILED", failedAt: now, lastError: error.slice(0, 300) },
      });
      return updated.count === 1;
    },
    async render(input) {
      rendered.push(input.token);
      return Buffer.from("coupon");
    },
    async upload() {
      return { ok: true, mediaId: "media-mock" };
    },
    async send() {
      return { ok: true, messageId: `wamid-mock-${randomUUID()}` };
    },
  };
}

async function tokens(mobile: string) {
  const rows = await prisma.coupon.findMany({
    where: { recipient: { eventId: EVENT, mobileLast10: mobile } },
    select: { mealType: true, token: true, revokedAt: true },
    orderBy: { mealType: "asc" },
  });
  return rows;
}

describePg("coupon issuance reuse (PostgreSQL)", () => {
  afterAll(async () => {
    if (mobiles.size > 0) {
      await prisma.couponRecipient.deleteMany({
        where: { eventId: EVENT, mobileLast10: { in: [...mobiles] } },
      });
    }
  });

  it("talks only to the disposable database", async () => {
    const rows = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    expect(rows[0]?.name).toBe("career_uttsav_batch1_test");
  });

  it("reuses a migrated lunch and refreshment pair on repeated send and resend", async () => {
    const mobile = "9611000001";
    await seedRecipient({
      mobile,
      coupons: [
        { mealType: "LUNCH", token: "migrated-lunch-token-aaaaaaaa" },
        { mealType: "SNACKS", token: "migrated-snacks-token-bbbbbbbb" },
      ],
    });
    const lunch = await prisma.coupon.findFirst({
      where: { token: "migrated-lunch-token-aaaaaaaa" },
      select: { id: true },
    });
    await prisma.couponRedemption.create({
      data: {
        id: randomUUID(),
        couponId: lunch!.id,
        redeemedOn: new Date("2026-12-01T00:00:00.000Z"),
        redeemedAt: new Date("2026-12-01T04:00:00.000Z"),
        servingSlot: "LUNCH",
      },
    });
    const deps = mockedDispatchDeps();
    const first = await dispatchCouponMessages([target(mobile)], "send", EVENT, deps);
    const second = await dispatchCouponMessages([target(mobile)], "send", EVENT, deps);
    const resent = await dispatchCouponMessages([target(mobile)], "resend", EVENT, deps);
    expect(first.failed).toEqual([]);
    expect(first.results[0]?.created).toBe(false);
    expect(first.results[0]?.meals.map((meal) => meal.action)).toEqual(["sent", "sent"]);
    expect(second.results[0]?.meals.map((meal) => meal.action)).toEqual(["skipped", "skipped"]);
    expect(resent.results[0]?.meals.map((meal) => meal.action)).toEqual(["sent", "sent"]);
    const stored = await tokens(mobile);
    expect(stored.map((row) => ({ mealType: row.mealType, token: row.token, revoked: row.revokedAt }))).toEqual([
      { mealType: "LUNCH", token: "migrated-lunch-token-aaaaaaaa", revoked: null },
      { mealType: "SNACKS", token: "migrated-snacks-token-bbbbbbbb", revoked: null },
    ]);
    await issueCouponPairs(EVENT, [target(mobile)]);
    const redemptions = await prisma.couponRedemption.count({ where: { couponId: lunch!.id } });
    expect(redemptions).toBe(1);
    expect((await tokens(mobile)).map((row) => row.token)).toEqual([
      "migrated-lunch-token-aaaaaaaa",
      "migrated-snacks-token-bbbbbbbb",
    ]);
  });

  it("reuses both revoked meal rows without inserting replacements", async () => {
    const mobile = "9611000009";
    const revokedAt = new Date("2026-01-02T00:00:00.000Z");
    await seedRecipient({
      mobile,
      coupons: [
        { mealType: "LUNCH", token: "both-revoked-lunch-token-iiii", revokedAt },
        { mealType: "SNACKS", token: "both-revoked-snacks-token-jjjj", revokedAt },
      ],
    });
    const first = await issueCouponPairs(EVENT, [target(mobile)]);
    const second = await issueCouponPairs(EVENT, [target(mobile)]);
    expect(first.issued[0]?.lunchToken).toBe("both-revoked-lunch-token-iiii");
    expect(second.issued[0]?.snacksToken).toBe("both-revoked-snacks-token-jjjj");
    const stored = await tokens(mobile);
    expect(stored).toHaveLength(2);
    expect(stored.every((row) => row.revokedAt !== null)).toBe(true);
    const deps = mockedDispatchDeps();
    const sent = await dispatchCouponMessages([target(mobile)], "send", EVENT, deps);
    const resent = await dispatchCouponMessages([target(mobile)], "resend", EVENT, deps);
    expect(deps.rendered).toEqual([]);
    expect(sent.results[0]?.meals.every((meal) => meal.reason === "Coupon revoked")).toBe(true);
    expect(resent.results[0]?.meals.every((meal) => meal.reason === "Coupon revoked")).toBe(true);
    expect((await tokens(mobile)).map((row) => row.token)).toEqual([
      "both-revoked-lunch-token-iiii",
      "both-revoked-snacks-token-jjjj",
    ]);
  });

  it("does not insert over a revoked refreshment row that still owns the meal key", async () => {
    const mobile = "9611000002";
    const revokedAt = new Date("2026-01-01T00:00:00.000Z");
    await seedRecipient({
      mobile,
      coupons: [
        { mealType: "LUNCH", token: "revoked-case-lunch-token-cccc" },
        { mealType: "SNACKS", token: "revoked-case-snacks-token-dddd", revokedAt },
      ],
    });
    const issued = await issueCouponPairs(EVENT, [target(mobile)]);
    expect(issued.failed).toEqual([]);
    expect(issued.issued[0]?.lunchToken).toBe("revoked-case-lunch-token-cccc");
    expect(issued.issued[0]?.snacksToken).toBe("revoked-case-snacks-token-dddd");
    const again = await issueCouponPairs(EVENT, [target(mobile)]);
    expect(again.issued[0]?.snacksToken).toBe("revoked-case-snacks-token-dddd");
    expect(await tokens(mobile)).toHaveLength(2);
  });

  it("sends the active meal and skips the revoked meal on send and resend", async () => {
    const mobile = "9611000010";
    const revokedAt = new Date("2026-01-03T00:00:00.000Z");
    await seedRecipient({
      mobile,
      zone: "ZONE_2",
      coupons: [
        { mealType: "LUNCH", token: "active-lunch-token-kkkkkkkkkk" },
        { mealType: "SNACKS", token: "revoked-snacks-token-llllllll", revokedAt },
      ],
    });
    await prisma.coupon.update({
      where: { token: "revoked-snacks-token-llllllll" },
      data: { deliveryStatus: "FAILED" },
    });
    const lunch = await prisma.coupon.findFirst({
      where: { token: "active-lunch-token-kkkkkkkkkk" },
      select: { id: true },
    });
    await prisma.couponRedemption.create({
      data: {
        id: randomUUID(),
        couponId: lunch!.id,
        redeemedOn: new Date("2026-12-02T00:00:00.000Z"),
        redeemedAt: new Date("2026-12-02T04:00:00.000Z"),
        servingSlot: "LUNCH",
      },
    });
    const deps = mockedDispatchDeps();
    const sent = await dispatchCouponMessages([target(mobile)], "send", EVENT, deps);
    expect(sent.results[0]?.meals).toEqual([
      expect.objectContaining({ meal: "lunch", action: "sent", status: "ACCEPTED" }),
      expect.objectContaining({
        meal: "snacks",
        action: "skipped",
        status: "FAILED",
        reason: "Coupon revoked",
      }),
    ]);
    expect(deps.rendered).toEqual(["active-lunch-token-kkkkkkkkkk"]);

    await prisma.coupon.update({
      where: { token: "revoked-snacks-token-llllllll" },
      data: { deliveryStatus: "ACCEPTED" },
    });
    deps.rendered.length = 0;
    const resent = await dispatchCouponMessages([target(mobile)], "resend", EVENT, deps);
    expect(resent.results[0]?.meals.find((meal) => meal.meal === "lunch")?.action).toBe("sent");
    expect(resent.results[0]?.meals.find((meal) => meal.meal === "snacks")).toMatchObject({
      action: "skipped",
      reason: "Coupon revoked",
    });
    expect(deps.rendered).toEqual(["active-lunch-token-kkkkkkkkkk"]);

    const stored = await tokens(mobile);
    expect(stored).toEqual([
      { mealType: "LUNCH", token: "active-lunch-token-kkkkkkkkkk", revokedAt: null },
      { mealType: "SNACKS", token: "revoked-snacks-token-llllllll", revokedAt },
    ]);
    const zone = await prisma.couponRecipient.findUnique({
      where: { eventId_mobileLast10: { eventId: EVENT, mobileLast10: mobile } },
      select: { foodZone: true },
    });
    expect(zone?.foodZone).toBe("ZONE_2");
    expect(await prisma.couponRedemption.count({ where: { couponId: lunch!.id } })).toBe(1);

    const images: string[] = [];
    const texts: string[] = [];
    const keywordRendered: string[] = [];
    const keywordDeps = {
      async render(input: { token: string; meal: "LUNCH" | "SNACKS" }) {
        keywordRendered.push(input.token);
        return Buffer.from("coupon");
      },
      async upload() {
        return { ok: true as const, mediaId: "media-keyword" };
      },
      async sendImage(_to: string, mediaId: string) {
        images.push(mediaId);
      },
      async sendText(_to: string, text: string) {
        texts.push(text);
      },
    };
    await replyToFoodCouponKeyword({ waId: `91${mobile}`, meal: "snacks" }, keywordDeps);
    await replyToFoodCouponKeyword({ waId: `91${mobile}`, meal: "lunch" }, keywordDeps);
    expect(keywordRendered).toEqual(["active-lunch-token-kkkkkkkkkk"]);
    expect(images).toEqual(["media-keyword"]);
    expect(texts[0]).toMatch(/no career uttsav food coupon/i);
  });

  it("rebinds an active employee and sends the replacement tokens, not the revoked ones", async () => {
    const mobile = "9611000011";
    const employeeId = randomUUID();
    const revokedAt = new Date("2026-01-04T00:00:00.000Z");
    await prisma.couponEmployee.create({
      data: {
        id: employeeId,
        eventId: EVENT,
        name: "Nila Menon",
        designation: "Coordinator",
        institution: "River College",
        mobileNumber: mobile,
        mobileLast10: mobile,
      },
    });
    try {
      await seedRecipient({
        mobile,
        name: "Nila Menon",
        zone: "ZONE_2",
        coupons: [
          { mealType: "LUNCH", token: "employee-revoked-lunch-mmmmmm", revokedAt },
          { mealType: "SNACKS", token: "employee-revoked-snacks-nnnnnn", revokedAt },
        ],
      });
      const lunch = await prisma.coupon.findFirst({
        where: { token: "employee-revoked-lunch-mmmmmm" },
        select: { id: true },
      });
      await prisma.couponRedemption.create({
        data: {
          id: randomUUID(),
          couponId: lunch!.id,
          redeemedOn: new Date("2026-12-03T00:00:00.000Z"),
          redeemedAt: new Date("2026-12-03T04:00:00.000Z"),
          servingSlot: "LUNCH",
        },
      });
      await prisma.couponRecipient.update({
        where: { eventId_mobileLast10: { eventId: EVENT, mobileLast10: mobile } },
        data: { sourceKind: "employee", sourceEmployeeId: employeeId },
      });
      const deps = mockedDispatchDeps();
      const sent = await dispatchCouponMessages(
        [
          {
            name: "Nila Menon",
            designation: "Coordinator",
            institution: "River College",
            phone: mobile,
            sourceKind: "employee",
            sourceEmployeeId: employeeId,
          },
        ],
        "send",
        EVENT,
        deps
      );
      expect(sent.failed).toEqual([]);
      expect(sent.results[0]?.meals.map((meal) => meal.action)).toEqual(["sent", "sent"]);
      expect(deps.rendered).not.toContain("employee-revoked-lunch-mmmmmm");
      expect(deps.rendered).not.toContain("employee-revoked-snacks-nnnnnn");
      const stored = await tokens(mobile);
      expect(stored.every((row) => row.revokedAt === null)).toBe(true);
      expect(stored.map((row) => row.token)).toEqual(deps.rendered);
      const zone = await prisma.couponRecipient.findUnique({
        where: { eventId_mobileLast10: { eventId: EVENT, mobileLast10: mobile } },
        select: { foodZone: true },
      });
      expect(zone?.foodZone).toBe("ZONE_2");
      expect(await prisma.couponRedemption.count({ where: { couponId: lunch!.id } })).toBe(1);
    } finally {
      await prisma.couponEmployee.deleteMany({ where: { id: employeeId } });
    }
  });

  it("creates only the missing meal and keeps the existing token", async () => {
    const mobile = "9611000003";
    await seedRecipient({
      mobile,
      coupons: [{ mealType: "LUNCH", token: "lunch-only-token-eeeeeeeeee" }],
    });
    const issued = await issueCouponPairs(EVENT, [target(mobile)]);
    expect(issued.issued[0]?.lunchToken).toBe("lunch-only-token-eeeeeeeeee");
    expect(issued.issued[0]?.snacksToken).not.toBe("lunch-only-token-eeeeeeeeee");
    const again = await issueCouponPairs(EVENT, [target(mobile)]);
    expect(again.issued[0]?.snacksToken).toBe(issued.issued[0]?.snacksToken);
    expect(await tokens(mobile)).toHaveLength(2);
  });

  it("creates a pair for a zoned recipient with no coupons and reuses it", async () => {
    const mobile = "9611000004";
    await seedRecipient({ mobile, zone: "ZONE_2" });
    const created = await issueCouponPairs(EVENT, [target(mobile)]);
    const reused = await issueCouponPairs(EVENT, [target(mobile)]);
    const zone = await prisma.couponRecipient.findUnique({
      where: { eventId_mobileLast10: { eventId: EVENT, mobileLast10: mobile } },
      select: { foodZone: true },
    });
    expect(zone?.foodZone).toBe("ZONE_2");
    expect(created.issued[0]?.lunchToken).toBe(reused.issued[0]?.lunchToken);
    expect(created.issued[0]?.snacksToken).toBe(reused.issued[0]?.snacksToken);
  });

  it("issues one shared-mobile identity and one new recipient", async () => {
    const shared = "9611000005";
    const fresh = "9611000006";
    mobiles.add(fresh);
    await seedRecipient({
      mobile: shared,
      coupons: [
        { mealType: "LUNCH", token: "shared-lunch-token-ffffffff" },
        { mealType: "SNACKS", token: "shared-snacks-token-gggggggg" },
      ],
    });
    const issued = await issueCouponPairs(EVENT, [
      target(shared, "Shared Rep"),
      target(`+91 ${shared}`, "Shared Twin"),
      target(fresh, "Nila Menon"),
    ]);
    expect(issued.failed).toEqual([]);
    expect(issued.issued).toHaveLength(2);
    expect(issued.issued.find((row) => row.mobileLast10 === shared)?.lunchToken).toBe(
      "shared-lunch-token-ffffffff"
    );
    expect(issued.issued.find((row) => row.mobileLast10 === fresh)?.created).toBe(true);
  });

  it("survives concurrent issuance without duplicating meals", async () => {
    const mobile = "9611000007";
    await seedRecipient({
      mobile,
      coupons: [{ mealType: "LUNCH", token: "race-lunch-token-hhhhhhhhhh" }],
    });
    const [left, right] = await Promise.all([
      issueCouponPairs(EVENT, [target(mobile)]),
      issueCouponPairs(EVENT, [target(mobile)]),
    ]);
    expect(left.issued[0]?.lunchToken).toBe("race-lunch-token-hhhhhhhhhh");
    expect(right.issued[0]?.lunchToken).toBe("race-lunch-token-hhhhhhhhhh");
    expect(left.issued[0]?.snacksToken).toBe(right.issued[0]?.snacksToken);
    expect(await tokens(mobile)).toHaveLength(2);

    const fresh = "9611000008";
    mobiles.add(fresh);
    await Promise.all([
      issueCouponPairs(EVENT, [target(fresh, "New One")]),
      issueCouponPairs(EVENT, [target(fresh, "New Two")]),
    ]);
    const rows = await prisma.couponRecipient.findMany({
      where: { eventId: EVENT, mobileLast10: fresh },
      include: { coupons: true },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.coupons).toHaveLength(2);
  });
});
