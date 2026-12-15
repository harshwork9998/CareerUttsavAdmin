import { randomUUID } from "node:crypto";

import type { FoodZone } from "@/lib/coupons/food-zone";
import { defaultFoodZoneForSourceKind, parseFoodZoneInput } from "@/lib/coupons/food-zone";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { normalizeIndianMobileInput } from "@/lib/indian-mobile";
import { prisma } from "@/lib/server/prisma";

export type RecipientZoneTarget = {
  mobileLast10: string;
  foodZone: FoodZone;
  recipientName: string;
  designation?: string | null;
  institution: string;
  sourceKind: "representative" | "employee";
  sourcePartnerId?: string | null;
  sourceEmployeeId?: string | null;
};

export function parseRecipientZoneTargets(body: unknown): RecipientZoneTarget[] | { error: string } {
  if (!body || typeof body !== "object") return { error: "Invalid body" };
  const rows = (body as { recipients?: unknown }).recipients;
  if (!Array.isArray(rows) || rows.length === 0) {
    return { error: "recipients array is required" };
  }
  const parsed: RecipientZoneTarget[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") return { error: "Invalid recipient row" };
    const mobileLast10 = normalizeIndianMobileInput(String((row as { phone?: string }).phone ?? ""));
    const zone = parseFoodZoneInput((row as { foodZone?: unknown }).foodZone);
    const name = String((row as { name?: string }).name ?? "").trim();
    const institution = String((row as { institution?: string }).institution ?? "").trim();
    const sourceKind = (row as { sourceKind?: string }).sourceKind;
    if (!mobileLast10 || !zone || !name || !institution) {
      return { error: "Each recipient needs phone, foodZone, name, and institution" };
    }
    if (sourceKind !== "representative" && sourceKind !== "employee") {
      return { error: "sourceKind must be representative or employee" };
    }
    parsed.push({
      mobileLast10,
      foodZone: zone,
      recipientName: name,
      designation: (row as { designation?: string }).designation?.trim() || null,
      institution,
      sourceKind,
      sourcePartnerId: (row as { sourcePartnerId?: string }).sourcePartnerId ?? null,
      sourceEmployeeId: (row as { sourceEmployeeId?: string }).sourceEmployeeId ?? null,
    });
  }
  return parsed;
}

/** Assign zone only — never issues coupons or sends WhatsApp. */
export async function assignRecipientFoodZones(
  targets: readonly RecipientZoneTarget[],
  eventId = CURRENT_EVENT_ID
): Promise<{ updated: number; created: number }> {
  let updated = 0;
  let created = 0;
  for (const target of targets) {
    const existing = await prisma.couponRecipient.findUnique({
      where: { eventId_mobileLast10: { eventId, mobileLast10: target.mobileLast10 } },
    });
    if (existing) {
      await prisma.couponRecipient.update({
        where: { id: existing.id },
        data: { foodZone: target.foodZone },
      });
      updated += 1;
      continue;
    }
    const defaultZone = defaultFoodZoneForSourceKind(target.sourceKind);
    await prisma.couponRecipient.create({
      data: {
        id: randomUUID(),
        eventId,
        mobileLast10: target.mobileLast10,
        recipientName: target.recipientName,
        designation: target.designation,
        institution: target.institution,
        sourceKind: target.sourceKind,
        sourcePartnerId: target.sourcePartnerId,
        sourceEmployeeId: target.sourceEmployeeId,
        foodZone: target.foodZone ?? defaultZone ?? "ZONE_1",
      },
    });
    created += 1;
  }
  return { updated, created };
}

export async function bulkSetRecipientFoodZone(input: {
  eventId?: string;
  recipientIds: string[];
  foodZone: FoodZone;
}): Promise<number> {
  const eventId = input.eventId ?? CURRENT_EVENT_ID;
  const result = await prisma.couponRecipient.updateMany({
    where: { id: { in: input.recipientIds }, eventId },
    data: { foodZone: input.foodZone },
  });
  return result.count;
}