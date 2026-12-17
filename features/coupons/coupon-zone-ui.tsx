"use client";

import {
  mealDeliveryExplanation,
  metaCouponErrorMeaning,
  presentMealDelivery,
  type CouponDeliveryState,
} from "@/lib/coupons/delivery-status";
import type { CouponIssuanceView, CouponMealEvidence } from "@/lib/coupons/representatives";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
  });
}

function evidenceFor(issuance: CouponIssuanceView, meal: "LUNCH" | "SNACKS") {
  return meal === "LUNCH" ? issuance.lunchEvidence : issuance.snacksEvidence;
}

function when(value: string | null | undefined): string {
  return value ? `${formatDateTimeKolkata(value)} IST` : "—";
}

function DeliveryDetails({
  meal,
  known,
  latest,
  kind,
  error,
  evidence,
}: {
  meal: string;
  known: CouponDeliveryState;
  latest: string | null;
  kind: string | null;
  error: string | null;
  evidence: CouponMealEvidence | null | undefined;
}) {
  const explanation = mealDeliveryExplanation(known);
  const errorMeaning = metaCouponErrorMeaning(evidence?.latestErrorCode);
  const verified =
    known === "SENT" || known === "DELIVERED" || known === "READ" ? known : null;
  const latestWeaker = latest === "FAILED" || latest === "SENDING" || latest === "ACCEPTED";
  return (
    <div className="space-y-1 text-xs">
      <p className="font-medium text-sm">{meal}</p>
      {explanation ? <p>{explanation}</p> : null}
      <p>Last dispatch: {when(evidence?.lastDispatchAt)}</p>
      <p>Sent: {when(evidence?.sentAt)}</p>
      <p>Delivered: {when(evidence?.deliveredAt)}</p>
      <p>Read: {when(evidence?.readAt)}</p>
      <p>Latest attempt: {latest ?? "—"}{kind ? ` (${kind})` : ""}</p>
      {error ? <p>Failure: {error}</p> : null}
      {evidence?.latestErrorCode ? (
        <p>
          Meta error code: {evidence.latestErrorCode}
          {errorMeaning ? ` — ${errorMeaning}` : ""}
        </p>
      ) : null}
      {verified && latestWeaker ? (
        <p>Previous successful status remains {verified.toLowerCase()}.</p>
      ) : null}
    </div>
  );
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
        {(
          [
            ["LUNCH", "Lunch", lunch],
            ["SNACKS", "Snacks", snacks],
          ] as const
        ).map(([meal, title, presentation]) => (
          <Popover key={meal}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-normal"
              >
                <span className={`h-2 w-2 rounded-full ${presentation.className}`} />
                {title} · {presentation.label}
                {presentation.read ? <span aria-hidden="true">✓✓</span> : null}
                {presentation.secondary ? (
                  <span className="text-muted-foreground">· {presentation.secondary}</span>
                ) : null}
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80">
              <DeliveryDetails
                meal={title}
                known={(meal === "LUNCH" ? issuance.lunchStatus : issuance.snacksStatus) as CouponDeliveryState}
                latest={(meal === "LUNCH" ? issuance.lunchLatestStatus : issuance.snacksLatestStatus) ?? null}
                kind={(meal === "LUNCH" ? issuance.lunchLatestKind : issuance.snacksLatestKind) ?? null}
                error={presentation.error}
                evidence={evidenceFor(issuance, meal)}
              />
            </PopoverContent>
          </Popover>
        ))}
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