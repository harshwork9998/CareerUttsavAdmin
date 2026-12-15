import type { FoodZone } from "@/lib/coupons/food-zone";
import { FOOD_COUPON_TEMPLATE_LANGUAGE } from "@/lib/coupons/food-coupon";

export const WHATSAPP_ZONE_LUNCH_TEMPLATES: Record<FoodZone, string> = {
  ZONE_1: "cu_zone1_lunch",
  ZONE_2: "cu_zone2_lunch",
};

export const WHATSAPP_ZONE_REFRESHMENT_TEMPLATES: Record<FoodZone, string> = {
  ZONE_1: "cu_zone1_refreshments",
  ZONE_2: "cu_zone2_refreshments",
};

export function whatsAppTemplateNameForCoupon(input: {
  meal: "LUNCH" | "SNACKS";
  zone: FoodZone;
}): string {
  if (input.meal === "LUNCH") {
    return WHATSAPP_ZONE_LUNCH_TEMPLATES[input.zone];
  }
  return WHATSAPP_ZONE_REFRESHMENT_TEMPLATES[input.zone];
}

export function assertWhatsAppZoneTemplateConfigured(input: {
  meal: "LUNCH" | "SNACKS";
  zone: FoodZone;
}): { templateName: string; languageCode: string } {
  const templateName = whatsAppTemplateNameForCoupon(input);
  if (!templateName?.trim()) {
    throw new Error(
      `Missing WhatsApp template mapping for ${input.meal} in ${input.zone}`
    );
  }
  return { templateName, languageCode: FOOD_COUPON_TEMPLATE_LANGUAGE };
}