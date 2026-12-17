import { describe, expect, it } from "vitest";

import type { CouponDispatchDeps } from "@/lib/server/coupons/dispatch";
import { dispatchCouponMessages } from "@/lib/server/coupons/dispatch";
import type { CouponIssueTarget } from "@/lib/server/coupons/issue";

const LUNCH_TOKEN = "lunch-token-abcdefghijklmnopqrstuvwxyz";
const SNACKS_TOKEN = "snacks-token-abcdefghijklmnopqrstuvwxyz";

function harness() {
  const rows = new Map<
    string,
    {
      id: string;
      mealType: "LUNCH" | "SNACKS";
      token: string;
      deliveryStatus: string;
      dispatchKind: string | null;
      sendClaimedAt: Date | null;
      revokedAt: Date | null;
      messageId: string | null;
    }
  >();
  rows.set("lunch", {
    id: "lunch",
    mealType: "LUNCH",
    token: LUNCH_TOKEN,
    deliveryStatus: "NOT_SENT",
    dispatchKind: null,
    sendClaimedAt: null,
    revokedAt: null,
    messageId: null,
  });
  rows.set("snacks", {
    id: "snacks",
    mealType: "SNACKS",
    token: SNACKS_TOKEN,
    deliveryStatus: "NOT_SENT",
    dispatchKind: null,
    sendClaimedAt: null,
    revokedAt: null,
    messageId: null,
  });
  let recipientsIssued = 0;
  const rendered: string[] = [];
  const sent: { couponType: string; mediaId: string }[] = [];
  let failSnacks = false;
  let clock = new Date("2026-11-30T10:00:00.000Z");
  let releaseUpload: (() => void) | null = null;
  let uploadEntered: (() => void) | null = null;
  const deps: CouponDispatchDeps = {
    now: () => clock,
    async issue(_eventId, targets) {
      const mobiles = new Set(
        targets.map((target) => target.phone.replace(/\D/g, "").slice(-10))
      );
      recipientsIssued = mobiles.size;
      return {
        failed: [],
        issued: [...mobiles].map((mobileLast10) => ({
          mobileLast10,
          created: rows.get("lunch")?.deliveryStatus === "NOT_SENT",
          reused: rows.get("lunch")?.deliveryStatus !== "NOT_SENT",
          recipientId: "recipient-1",
          recipientName: "Asha Rao",
          designation: "Dean",
          institution: "River College",
          lunchToken: LUNCH_TOKEN,
          snacksToken: SNACKS_TOKEN,
          deliveryStatus: "NOT_SENT" as const,
        })),
      };
    },
    async loadRecipient() {
      return {
        mobileLast10: "9876543210",
        recipientName: "Asha Rao",
        designation: "Dean",
        institution: "River College",
        foodZone: "ZONE_1" as const,
        coupons: [...rows.values()],
      };
    },
    async claim(input) {
      const row = [...rows.values()].find((item) => item.id === input.couponId);
      if (!row) return false;
      const stale =
        row.deliveryStatus === "SENDING" &&
        row.sendClaimedAt !== null &&
        row.sendClaimedAt < input.staleBefore;
      const allowed =
        input.mode === "resend"
          ? ["ACCEPTED", "DELIVERED", "SENT", "FAILED", "READ"]
          : ["NOT_SENT", "FAILED"];
      if (!stale && (row.deliveryStatus === "SENDING" || !allowed.includes(row.deliveryStatus))) {
        return false;
      }
      if (row.deliveryStatus !== "DELIVERED") row.deliveryStatus = "SENDING";
      row.sendClaimedAt = input.now;
      row.dispatchKind = input.dispatchKind;
      return true;
    },
    async confirmClaim(input) {
      const row = [...rows.values()].find((item) => item.id === input.couponId);
      if (
        !row ||
        (row.deliveryStatus !== "SENDING" && row.deliveryStatus !== "DELIVERED") ||
        row.sendClaimedAt?.getTime() !== input.claimedAt.getTime()
      ) {
        return null;
      }
      row.sendClaimedAt = input.now;
      return input.now;
    },
    async markAccepted(couponId, messageId, _now, claimedAt) {
      const row = [...rows.values()].find((item) => item.id === couponId);
      if (!row || row.sendClaimedAt?.getTime() !== claimedAt.getTime()) return false;
      if (row.deliveryStatus !== "DELIVERED") row.deliveryStatus = "ACCEPTED";
      row.messageId = messageId;
      return true;
    },
    async markFailed(couponId, _error, _now, claimedAt) {
      const row = [...rows.values()].find((item) => item.id === couponId);
      if (!row || row.sendClaimedAt?.getTime() !== claimedAt.getTime()) return false;
      if (row.deliveryStatus !== "DELIVERED") row.deliveryStatus = "FAILED";
      return true;
    },
    async render(input) {
      rendered.push(input.token);
      return Buffer.from(input.token);
    },
    async upload(png) {
      if (uploadEntered) {
        const notify = uploadEntered;
        uploadEntered = null;
        await new Promise<void>((resolve) => {
          releaseUpload = resolve;
          notify();
        });
      }
      return { ok: true, mediaId: `media-${png.toString("utf8").slice(0, 5)}` };
    },
    async send(input) {
      if (failSnacks && input.couponType === "snacks") return { ok: false, error: "meta_rejected" };
      sent.push(input);
      return { ok: true, messageId: `wamid.${input.couponType}` };
    },
  };
  return {
    deps,
    rows,
    sent,
    rendered,
    recipientCount: () => recipientsIssued,
    failSnacks() {
      failSnacks = true;
    },
    stopFailing() {
      failSnacks = false;
    },
    advance(ms: number) {
      clock = new Date(clock.getTime() + ms);
    },
    holdNextUpload() {
      return new Promise<void>((entered) => {
        uploadEntered = entered;
      });
    },
    releaseHeldUpload() {
      releaseUpload?.();
    },
  };
}

const target: CouponIssueTarget = {
  name: "Asha Rao",
  designation: "Dean",
  institution: "River College",
  phone: "+91 98765 43210",
  sourceKind: "representative",
};

describe("coupon WhatsApp dispatch", () => {
  it("sends lunch and snacks separately and records acceptance, not delivery", async () => {
    const { deps, sent, rows } = harness();
    const result = await dispatchCouponMessages(
      [target, { ...target, phone: "09876543210", institution: "Hill University" }],
      "send",
      "evt-001",
      deps
    );
    expect(result.results).toHaveLength(1);
    expect(sent.map((message) => message.couponType)).toEqual(["lunch", "snacks"]);
    expect(rows.get("lunch")?.deliveryStatus).toBe("ACCEPTED");
    expect(rows.get("snacks")?.deliveryStatus).toBe("ACCEPTED");
    expect(rows.get("lunch")?.token).toBe(LUNCH_TOKEN);
    expect(rows.get("lunch")?.deliveryStatus).not.toBe("DELIVERED");
  });

  it("does not send an accepted meal again", async () => {
    const state = harness();
    await dispatchCouponMessages([target], "send", "evt-001", state.deps);
    state.sent.length = 0;
    const second = await dispatchCouponMessages([target], "send", "evt-001", state.deps);
    expect(state.sent).toEqual([]);
    expect(second.results[0]?.meals.every((meal) => meal.action === "skipped")).toBe(true);
    expect(state.rows.get("lunch")?.token).toBe(LUNCH_TOKEN);
  });

  it("retries only the failed meal", async () => {
    const state = harness();
    state.failSnacks();
    await dispatchCouponMessages([target], "send", "evt-001", state.deps);
    expect(state.rows.get("lunch")?.deliveryStatus).toBe("ACCEPTED");
    expect(state.rows.get("snacks")?.deliveryStatus).toBe("FAILED");
    state.sent.length = 0;
    state.stopFailing();
    const retry = await dispatchCouponMessages([target], "send", "evt-001", state.deps);
    expect(retry.results[0]?.meals.find((meal) => meal.meal === "lunch")?.action).toBe("skipped");
    expect(retry.results[0]?.meals.find((meal) => meal.meal === "snacks")?.action).toBe("sent");
    expect(retry.results[0]?.meals.find((meal) => meal.meal === "snacks")?.dispatchKind).toBe("retry");
    expect(state.rows.get("snacks")?.token).toBe(SNACKS_TOKEN);
  });

  it("does not send, resend, or retry a revoked meal", async () => {
    const state = harness();
    const revokedAt = new Date("2026-01-01T00:00:00.000Z");
    state.rows.get("snacks")!.revokedAt = revokedAt;
    state.rows.get("snacks")!.deliveryStatus = "FAILED";
    const sent = await dispatchCouponMessages([target], "send", "evt-001", state.deps);
    expect(sent.results[0]?.meals.find((meal) => meal.meal === "lunch")?.action).toBe("sent");
    expect(sent.results[0]?.meals.find((meal) => meal.meal === "snacks")).toMatchObject({
      action: "skipped",
      reason: "Coupon revoked",
    });
    expect(state.rendered).toEqual([LUNCH_TOKEN]);
    expect(state.sent.map((message) => message.couponType)).toEqual(["lunch"]);
    expect(state.rows.get("snacks")?.deliveryStatus).toBe("FAILED");
    expect(state.rows.get("snacks")?.token).toBe(SNACKS_TOKEN);
    expect(state.rows.get("snacks")?.revokedAt).toBe(revokedAt);

    state.rows.get("lunch")!.deliveryStatus = "ACCEPTED";
    state.rows.get("snacks")!.deliveryStatus = "ACCEPTED";
    state.rendered.length = 0;
    state.sent.length = 0;
    const resent = await dispatchCouponMessages([target], "resend", "evt-001", state.deps);
    expect(resent.results[0]?.meals.find((meal) => meal.meal === "lunch")?.action).toBe("sent");
    expect(resent.results[0]?.meals.find((meal) => meal.meal === "snacks")?.reason).toBe(
      "Coupon revoked"
    );
    expect(state.rendered).toEqual([LUNCH_TOKEN]);
    expect(state.sent.map((message) => message.couponType)).toEqual(["lunch"]);
  });

  it("resends a failed meal without replacing its token", async () => {
    const state = harness();
    state.rows.get("lunch")!.deliveryStatus = "FAILED";
    state.rows.get("snacks")!.deliveryStatus = "FAILED";
    const resent = await dispatchCouponMessages([target], "resend", "evt-001", state.deps);
    expect(resent.results[0]?.meals.map((meal) => meal.action)).toEqual(["sent", "sent"]);
    expect(state.rendered).toEqual([LUNCH_TOKEN, SNACKS_TOKEN]);
    expect(state.rows.get("lunch")?.token).toBe(LUNCH_TOKEN);
    expect(state.rows.get("snacks")?.token).toBe(SNACKS_TOKEN);
  });

  it("keeps a delivered meal delivered when a resend is rejected", async () => {
    const state = harness();
    state.rows.get("lunch")!.deliveryStatus = "DELIVERED";
    state.rows.get("snacks")!.deliveryStatus = "DELIVERED";
    state.failSnacks();
    const resent = await dispatchCouponMessages([target], "resend", "evt-001", state.deps);
    expect(resent.results[0]?.meals.map((meal) => meal.action)).toEqual(["sent", "failed"]);
    expect(state.rows.get("lunch")?.deliveryStatus).toBe("DELIVERED");
    expect(state.rows.get("snacks")?.deliveryStatus).toBe("DELIVERED");
    expect(state.rows.get("lunch")?.token).toBe(LUNCH_TOKEN);
    expect(state.rows.get("snacks")?.token).toBe(SNACKS_TOKEN);
  });

  it("resends the original token without a new entitlement", async () => {
    const state = harness();
    await dispatchCouponMessages([target], "send", "evt-001", state.deps);
    const before = state.rendered.slice();
    state.sent.length = 0;
    const resent = await dispatchCouponMessages([target], "resend", "evt-001", state.deps);
    expect(resent.results[0]?.meals.every((meal) => meal.dispatchKind === "resend")).toBe(true);
    expect(state.rendered.slice(before.length)).toEqual([LUNCH_TOKEN, SNACKS_TOKEN]);
    expect(state.rows.get("lunch")?.token).toBe(LUNCH_TOKEN);
    expect(state.rows.get("snacks")?.token).toBe(SNACKS_TOKEN);
    expect(state.recipientCount()).toBe(1);
  });

  it("lets one of two concurrent claims send", async () => {
    const state = harness();
    const [left, right] = await Promise.all([
      dispatchCouponMessages([target], "send", "evt-001", state.deps),
      dispatchCouponMessages([target], "send", "evt-001", state.deps),
    ]);
    const sentMeals = [...left.results, ...right.results]
      .flatMap((result) => result.meals)
      .filter((meal) => meal.action === "sent");
    expect(sentMeals.map((meal) => meal.meal).sort()).toEqual(["lunch", "snacks"]);
  });

  it("does not let a slow send and a reclaimed stale claim both dispatch", async () => {
    const state = harness();
    const entered = state.holdNextUpload();
    const slow = dispatchCouponMessages([target], "send", "evt-001", state.deps);
    await entered;
    state.advance(3 * 60 * 1000);
    const reclaimed = await dispatchCouponMessages([target], "send", "evt-001", state.deps);
    state.releaseHeldUpload();
    const original = await slow;
    const sentMeals = [...original.results, ...reclaimed.results]
      .flatMap((result) => result.meals)
      .filter((meal) => meal.action === "sent");
    expect(sentMeals.map((meal) => meal.meal).sort()).toEqual(["lunch", "snacks"]);
    expect(state.sent).toHaveLength(2);
    expect(state.rows.get("lunch")?.token).toBe(LUNCH_TOKEN);
    expect(state.rows.get("snacks")?.token).toBe(SNACKS_TOKEN);
  });
});
