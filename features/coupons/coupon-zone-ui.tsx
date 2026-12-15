"use client";

import { presentMealDelivery, type CouponDeliveryState } from "@/lib/coupons/delivery-status";
import type { CouponIssuanceView } from "@/lib/coupons/representatives";
import type { FoodZone, FoodZoneFilter } from "@/lib/coupons/food-zone";
import { foodZoneLabel } from "@/lib/coupons/food-zone";
import { formatAttendanceDateLabel } from "@/lib/registration-attendance";
import { formatDateTimeKolkata } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

function mealPresentation(
  issuance: CouponIssuanceView,
  meal: "LUNCH" | "SNACKS"
) {
  const known = meal === "LUNCH" ? issuance.lunchStatus : issuance.snacksStatus;
  return presentMealDelivery({
    knownStatus: known as CouponDeliveryState,
    latestStatus: (meal === "LUNCH" ? issuance.lunchLatestStatus : issuance.snacksLatestStatus) ?? null,
    latestKind: (meal === "LUNCH" ? issuance.lunchLatestKind : issuance.snacksLatestKind) ?? null,
    latestError: (meal === "LUNCH" ? issuance.lunchLatestError : issuance.snacksLatestError) ?? null,
    redeemed: issuance.redemptions.some((redemption) => redemption.meal === meal),
  });
}

function RedemptionDot({ active, title }: { active: boolean; title: string }) {
  return (
    <span
      title={title}
      className={`inline-block h-2.5 w-2.5 rounded-full ${active ? "bg-emerald-600" : "bg-muted-foreground/30"}`}
    />
  );
}

export function FoodZoneFilterSelect({
  value,
  onChange,
}: {
  value: FoodZoneFilter;
  onChange: (zone: FoodZoneFilter) => void;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as FoodZoneFilter)}>
      <SelectTrigger className="h-9 w-[140px]">
        <SelectValue placeholder="All zones" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ALL">All zones</SelectItem>
        <SelectItem value="ZONE_1">Zone 1</SelectItem>
        <SelectItem value="ZONE_2">Zone 2</SelectItem>
      </SelectContent>
    </Select>
  );
}

export function RecipientFoodZoneSelect({
  value,
  disabled,
  onChange,
}: {
  value: FoodZone | null;
  disabled?: boolean;
  onChange: (zone: FoodZone) => void;
}) {
  return (
    <Select
      value={value ?? undefined}
      disabled={disabled || !value}
      onValueChange={(v) => onChange(v as FoodZone)}
    >
      <SelectTrigger className="h-8 w-[112px]">
        <SelectValue placeholder="Zone" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ZONE_1">Zone 1</SelectItem>
        <SelectItem value="ZONE_2">Zone 2</SelectItem>
      </SelectContent>
    </Select>
  );
}

export function CompactCouponStatus({
  issuance,
  sharedMobile,
}: {
  issuance: CouponIssuanceView | null;
  sharedMobile?: boolean;
}) {
  if (!issuance) {
    return <p className="text-xs text-muted-foreground">No coupon pair yet — zone saved without WhatsApp.</p>;
  }
  const lunch = mealPresentation(issuance, "LUNCH");
  const snacks = mealPresentation(issuance, "SNACKS");
  const latest = issuance.redemptions[0];

  return (
    <div className="space-y-2 text-xs">
      {sharedMobile ? (
        <p className="text-amber-800">
          Shared mobile: one canonical identity — zone and coupons apply to all linked records.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="gap-1.5 font-normal" title={lunch.error ?? undefined}>
          <span className={`h-2 w-2 rounded-full ${lunch.className}`} />
          Lunch · {lunch.label}
          {lunch.secondary ? <span className="text-muted-foreground">· {lunch.secondary}</span> : null}
        </Badge>
        <Badge variant="outline" className="gap-1.5 font-normal" title={snacks.error ?? undefined}>
          <span className={`h-2 w-2 rounded-full ${snacks.className}`} />
          Snacks · {snacks.label}
          {snacks.secondary ? <span className="text-muted-foreground">· {snacks.secondary}</span> : null}
        </Badge>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
        <span className="inline-flex items-center gap-1.5" title="Lunch redeemed today">
          <RedemptionDot active={issuance.lunchRedeemedToday} title="Lunch today" />
          Lunch today
        </span>
        <span className="inline-flex items-center gap-1.5" title="Morning refreshment today">
          <RedemptionDot active={issuance.refreshmentMorningRedeemedToday} title="AM snacks" />
          AM snacks
        </span>
        <span className="inline-flex items-center gap-1.5" title="Afternoon refreshment today">
          <RedemptionDot active={issuance.refreshmentAfternoonRedeemedToday} title="PM snacks" />
          PM snacks
        </span>
      </div>
      {latest ? (
        <p className="text-muted-foreground">
          Latest: {latest.servingLabel}
          {latest.redemptionZoneLabel ? ` · ${latest.redemptionZoneLabel}` : ""} ·{" "}
          {formatAttendanceDateLabel(latest.redemptionDate)} ·{" "}
          {formatDateTimeKolkata(latest.redeemedAt)} IST
        </p>
      ) : null}
      {issuance.redemptions.length > 0 ? (
        <details className="text-muted-foreground">
          <summary className="cursor-pointer text-foreground/80">Redemption history</summary>
          <ul className="mt-1 space-y-0.5">
            {issuance.redemptions.map((redemption) => (
              <li key={`${redemption.meal}-${redemption.redeemedAt}`}>
                {redemption.servingLabel}
                {redemption.redemptionZoneLabel ? ` · ${redemption.redemptionZoneLabel}` : ""} ·{" "}
                {formatAttendanceDateLabel(redemption.redemptionDate)} ·{" "}
                {formatDateTimeKolkata(redemption.redeemedAt)} IST · {redemption.operatorName}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export function matchesFoodZoneFilter(
  zone: FoodZone | null | undefined,
  filter: FoodZoneFilter
): boolean {
  if (filter === "ALL") return true;
  return zone === filter;
}

export function foodZoneDisplay(zone: FoodZone | null | undefined): string {
  return zone ? foodZoneLabel(zone) : "—";
}