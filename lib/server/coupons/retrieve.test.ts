import { describe, expect, it } from "vitest";

import { replyToFoodCouponKeyword } from "@/lib/server/coupons/retrieve";

describe("food coupon keyword retrieval", () => {
  it("sends the existing image and does not invent a coupon", async () => {
    const texts: string[] = [];
    const images: string[] = [];
    const rendered: string[] = [];
    await replyToFoodCouponKeyword(
      { waId: "919876543210", meal: "snacks" },
      {
        async findCoupon() {
          return {
            mealType: "SNACKS",
            token: "snacks-token-abcdefghijklmnopqrstuvwxyz",
            recipientName: "Asha Rao",
            designation: "Dean",
            institution: "River College",
            foodZone: "ZONE_1",
          };
        },
        async render(input) {
          rendered.push(input.token);
          return Buffer.from("png");
        },
        async upload() {
          return { ok: true, mediaId: "media-snacks" };
        },
        async sendImage(_to, mediaId) {
          images.push(mediaId);
        },
        async sendText(_to, text) {
          texts.push(text);
        },
      }
    );
    expect(images).toEqual(["media-snacks"]);
    expect(rendered).toEqual(["snacks-token-abcdefghijklmnopqrstuvwxyz"]);
    expect(texts).toEqual([]);
  });

  it("does not send an image when the number has no coupon", async () => {
    const texts: string[] = [];
    const images: string[] = [];
    await replyToFoodCouponKeyword(
      { waId: "919111111111", meal: "lunch" },
      {
        async findCoupon() {
          return null;
        },
        async render() {
          throw new Error("should not render");
        },
        async upload() {
          return { ok: true, mediaId: "nope" };
        },
        async sendImage(_to, mediaId) {
          images.push(mediaId);
        },
        async sendText(_to, text) {
          texts.push(text);
        },
      }
    );
    expect(images).toEqual([]);
    expect(texts[0]).toMatch(/no career uttsav food coupon/i);
  });
});
