import { phoneLast10FromWaId } from "@/lib/server/whatsapp/campaign-phone";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { renderFoodCouponPng } from "@/lib/server/coupons/coupon-image";
import { prisma } from "@/lib/server/prisma";
import {
  sendWhatsAppImage,
  sendWhatsAppText,
  uploadWhatsAppMedia,
} from "@/lib/server/whatsapp/meta-client";
import { maskWaId } from "@/lib/server/whatsapp/meta-webhook";
import { foodCouponsEnabled } from "@/lib/coupons/food-coupons-enabled";
import type { FoodCouponKeyword } from "@/lib/coupons/keyword";
import { isEmployeeKeywordCouponAvailable } from "@/lib/server/coupons/employee-coupon-eligibility";
import type { FoodZone } from "@/lib/coupons/food-zone";

const NO_COUPON = "No Career Uttsav food coupon is issued for this number.";

type StoredCoupon = {
  mealType: "LUNCH" | "SNACKS";
  token: string;
  recipientName: string;
  designation: string | null;
  institution: string;
  foodZone: FoodZone;
};

export type FoodCouponRetrieveDeps = {
  findCoupon: (mobileLast10: string, meal: FoodCouponKeyword) => Promise<StoredCoupon | null>;
  render: typeof renderFoodCouponPng;
  upload: (png: Buffer, filename: string) => Promise<{ ok: true; mediaId: string } | { ok: false }>;
  sendImage: (to: string, mediaId: string) => Promise<void>;
  sendText: (to: string, text: string) => Promise<void>;
};

const prismaRetrieveDeps: FoodCouponRetrieveDeps = {
  async findCoupon(mobileLast10, meal) {
    const recipient = await prisma.couponRecipient.findUnique({
      where: { eventId_mobileLast10: { eventId: CURRENT_EVENT_ID, mobileLast10 } },
      include: {
        coupons: { select: { mealType: true, token: true, revokedAt: true } },
      },
    });
    const coupon = recipient?.coupons.find(
      (row) => row.mealType === (meal === "lunch" ? "LUNCH" : "SNACKS")
    );
    if (!recipient || !coupon) return null;
    if (coupon.revokedAt) return null;
    const available = await isEmployeeKeywordCouponAvailable(recipient);
    if (!available) return null;
    return {
      mealType: coupon.mealType,
      token: coupon.token,
      recipientName: recipient.recipientName,
      designation: recipient.designation,
      institution: recipient.institution,
      foodZone: recipient.foodZone as FoodZone,
    };
  },
  render: renderFoodCouponPng,
  async upload(png, filename) {
    const uploaded = await uploadWhatsAppMedia({
      mimeType: "image/png",
      filename,
      contentBase64: png.toString("base64"),
    });
    return uploaded.success ? { ok: true, mediaId: uploaded.mediaId } : { ok: false };
  },
  async sendImage(to, mediaId) {
    await sendWhatsAppImage({ to, mediaId });
  },
  async sendText(to, text) {
    await sendWhatsAppText({ to, text });
  },
};

export async function replyToFoodCouponKeyword(
  input: {
    waId: string;
    meal: FoodCouponKeyword;
  },
  deps: Partial<FoodCouponRetrieveDeps> = {}
): Promise<void> {
  if (!foodCouponsEnabled()) return;
  const resolved: FoodCouponRetrieveDeps = { ...prismaRetrieveDeps, ...deps };
  const mobileLast10 = phoneLast10FromWaId(input.waId);
  const coupon = mobileLast10 ? await resolved.findCoupon(mobileLast10, input.meal) : null;
  if (!coupon) {
    await resolved.sendText(input.waId, NO_COUPON);
    return;
  }
  const png = await resolved.render({
    meal: coupon.mealType,
    foodZone: coupon.foodZone,
    recipientName: coupon.recipientName,
    designation: coupon.designation,
    institution: coupon.institution,
    token: coupon.token,
  });
  const uploaded = await resolved.upload(png, `${input.meal}-coupon.png`);
  if (!uploaded.ok) {
    console.error("[food-coupon] retrieval upload failed", {
      meal: input.meal,
      sender: maskWaId(input.waId),
    });
    await resolved.sendText(input.waId, "The food coupon could not be sent just now. Please try again.");
    return;
  }
  await resolved.sendImage(input.waId, uploaded.mediaId);
}
