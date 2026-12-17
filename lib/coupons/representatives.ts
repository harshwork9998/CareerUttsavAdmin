import { CURRENT_EVENT_ID } from "@/lib/current-events";
import type { FoodZone } from "@/lib/coupons/food-zone";
import { foodZoneLabel } from "@/lib/coupons/food-zone";
import { normalizeIndianMobileInput } from "@/lib/indian-mobile";
import type { PartnerRepresentative } from "@/types";

export type CouponMealStatus =
  | "NOT_SENT"
  | "SENDING"
  | "ACCEPTED"
  | "DELIVERED"
  | "FAILED"
  | "SENT"
  | "READ";

export type CouponMealEvidence = {
  acceptedAt: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  failedAt: string | null;
  lastDispatchAt: string | null;
  latestErrorCode: string | null;
};

export type CouponRedemptionView = {
  meal: "LUNCH" | "SNACKS";
  servingLabel: string;
  redemptionDate: string;
  redeemedAt: string;
  operatorName: string;
  redemptionZone: FoodZone | null;
  redemptionZoneLabel: string | null;
};

export type CouponIssuanceView = {
  recipientName: string;
  designation: string | null;
  institution: string;
  lunchStatus: CouponMealStatus;
  snacksStatus: CouponMealStatus;
  lunchDispatch: string | null;
  snacksDispatch: string | null;
  lunchLatestStatus?: CouponMealStatus | null;
  snacksLatestStatus?: CouponMealStatus | null;
  lunchLatestKind?: string | null;
  snacksLatestKind?: string | null;
  lunchLatestError?: string | null;
  snacksLatestError?: string | null;
  lunchEvidence?: CouponMealEvidence | null;
  snacksEvidence?: CouponMealEvidence | null;
  lunchRedeemedToday: boolean;
  snacksRedeemedToday: boolean;
  refreshmentMorningRedeemedToday: boolean;
  refreshmentAfternoonRedeemedToday: boolean;
  redemptions: CouponRedemptionView[];
};

export type RepresentativeCouponRow = {
  selectionKey: string;
  partnerId: string;
  eventId: string;
  institution: string;
  name: string;
  designation: string;
  phone: string;
  mobileLast10: string | null;
  extraFields: { label: string; value: string }[];
  sharedRecordCount: number;
  issuance: CouponIssuanceView | null;
  snapshotDiffers: boolean;
  recipientId: string | null;
  foodZone: FoodZone | null;
};

export type UniversityCouponCard = {
  partnerId: string;
  institution: string;
  eventId: string;
  representatives: RepresentativeCouponRow[];
};

const KNOWN_REPRESENTATIVE_KEYS = new Set(["name", "designation", "phone"]);

function textValue(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function extraFields(value: PartnerRepresentative): { label: string; value: string }[] {
  const extras: { label: string; value: string }[] = [];
  for (const [key, raw] of Object.entries(value)) {
    if (KNOWN_REPRESENTATIVE_KEYS.has(key)) continue;
    const text = textValue(raw);
    if (!text) continue;
    extras.push({ label: key, value: text });
  }
  return extras;
}

export type PartnerRepresentativeSource = {
  id: string;
  name: string;
  portalRepresentatives: unknown;
};

function submissionsForEvent(value: unknown, eventId: string): PartnerRepresentative[] {
  if (!Array.isArray(value)) return [];
  const rows: PartnerRepresentative[] = [];
  for (const submission of value) {
    if (!submission || typeof submission !== "object") continue;
    const record = submission as { eventId?: unknown; representatives?: unknown };
    if (record.eventId !== eventId || !Array.isArray(record.representatives)) continue;
    for (const representative of record.representatives) {
      if (!representative || typeof representative !== "object") continue;
      const row = representative as PartnerRepresentative;
      rows.push(row);
    }
  }
  return rows;
}

export type RecipientDirectoryMeta = {
  recipientId: string;
  foodZone: FoodZone;
};

export function universityCardsFromPartners(
  partners: readonly PartnerRepresentativeSource[],
  issuanceByMobile: ReadonlyMap<string, CouponIssuanceView>,
  eventId = CURRENT_EVENT_ID,
  extraSharers: readonly { mobileLast10: string }[] = [],
  recipientMetaByMobile: ReadonlyMap<string, RecipientDirectoryMeta> = new Map()
): { cards: UniversityCouponCard[]; otherEventRepresentativeCount: number } {
  const cards: UniversityCouponCard[] = [];
  let otherEventRepresentativeCount = 0;

  for (const partner of partners) {
    if (Array.isArray(partner.portalRepresentatives)) {
      for (const submission of partner.portalRepresentatives) {
        if (!submission || typeof submission !== "object") continue;
        const record = submission as { eventId?: unknown; representatives?: unknown };
        if (record.eventId === eventId) continue;
        if (Array.isArray(record.representatives)) {
          otherEventRepresentativeCount += record.representatives.length;
        }
      }
    }

    const representatives = submissionsForEvent(partner.portalRepresentatives, eventId);
    if (representatives.length === 0) continue;
    const rows: RepresentativeCouponRow[] = representatives.map((representative, index) => {
      const phone = textValue(representative.phone);
      const mobileLast10 = normalizeIndianMobileInput(phone);
      return {
        selectionKey: `${partner.id}:${index}:${mobileLast10 ?? "invalid"}`,
        partnerId: partner.id,
        eventId,
        institution: partner.name.trim(),
        name: textValue(representative.name),
        designation: textValue(representative.designation),
        phone,
        mobileLast10,
        extraFields: extraFields(representative),
        sharedRecordCount: 0,
        issuance: mobileLast10 ? (issuanceByMobile.get(mobileLast10) ?? null) : null,
        snapshotDiffers: false,
        recipientId: mobileLast10 ? (recipientMetaByMobile.get(mobileLast10)?.recipientId ?? null) : null,
        foodZone: mobileLast10 ? (recipientMetaByMobile.get(mobileLast10)?.foodZone ?? null) : null,
      };
    });
    cards.push({
      partnerId: partner.id,
      institution: partner.name.trim(),
      eventId,
      representatives: rows,
    });
  }

  const counts = new Map<string, number>();
  for (const card of cards) {
    for (const row of card.representatives) {
      if (!row.mobileLast10) continue;
      counts.set(row.mobileLast10, (counts.get(row.mobileLast10) ?? 0) + 1);
    }
  }
  for (const extra of extraSharers) {
    if (!extra.mobileLast10) continue;
    counts.set(extra.mobileLast10, (counts.get(extra.mobileLast10) ?? 0) + 1);
  }
  for (const card of cards) {
    for (const row of card.representatives) {
      if (!row.mobileLast10) continue;
      row.sharedRecordCount = counts.get(row.mobileLast10) ?? 1;
      const issued = row.issuance;
      row.snapshotDiffers = Boolean(
        issued &&
          (issued.recipientName.trim().toLowerCase() !== row.name.trim().toLowerCase() ||
            issued.institution.trim().toLowerCase() !== row.institution.trim().toLowerCase())
      );
    }
  }

  return { cards, otherEventRepresentativeCount };
}
