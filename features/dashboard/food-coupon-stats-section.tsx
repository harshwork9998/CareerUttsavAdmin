"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import {
  FOOD_COUPON_STATS_EVENT_DATES,
  type FoodCouponStatsDate,
} from "@/lib/coupons/food-coupon-stats";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function FoodCouponStatsSection() {
  const [date, setDate] = useState<FoodCouponStatsDate>("2026-12-19");
  const statsQuery = useQuery({
    queryKey: ["food-coupon-stats", date],
    queryFn: async () => {
      const response = await fetch(`/api/coupons/food-statistics?date=${date}`);
      if (!response.ok) throw new Error("Could not load food coupon statistics");
      return response.json();
    },
  });

  const data = statsQuery.data;
  if (!data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Food coupon statistics</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">Loading…</CardContent>
      </Card>
    );
  }

  const rows = [
    {
      label: "Allocated recipients (current assignment)",
      z1: data.zones.ZONE_1.allocatedRecipients,
      z2: data.zones.ZONE_2.allocatedRecipients,
      combined: data.combined.allocatedRecipients,
    },
    {
      label: "Lunch redemptions",
      z1: data.zones.ZONE_1.lunchRedemptions,
      z2: data.zones.ZONE_2.lunchRedemptions,
      combined: data.combined.lunchRedemptions,
    },
    {
      label: "Morning refreshment redemptions",
      z1: data.zones.ZONE_1.morningRefreshmentRedemptions,
      z2: data.zones.ZONE_2.morningRefreshmentRedemptions,
      combined: data.combined.morningRefreshmentRedemptions,
    },
    {
      label: "Afternoon refreshment redemptions",
      z1: data.zones.ZONE_1.afternoonRefreshmentRedemptions,
      z2: data.zones.ZONE_2.afternoonRefreshmentRedemptions,
      combined: data.combined.afternoonRefreshmentRedemptions,
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Food coupon statistics</CardTitle>
          <p className="text-sm text-muted-foreground">
            Bengaluru event · IST date · redemption zone snapshot (not current assignment)
          </p>
        </div>
        <Select value={date} onValueChange={(v) => setDate(v as FoodCouponStatsDate)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FOOD_COUPON_STATS_EVENT_DATES.map((d) => (
              <SelectItem key={d} value={d}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="space-y-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Metric</TableHead>
              <TableHead className="text-right">Zone 1</TableHead>
              <TableHead className="text-right">Zone 2</TableHead>
              <TableHead className="text-right">Combined</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.label}>
                <TableCell>{row.label}</TableCell>
                <TableCell className="text-right font-mono">{row.z1}</TableCell>
                <TableCell className="text-right font-mono">{row.z2}</TableCell>
                <TableCell className="text-right font-mono">{row.combined}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {(data.combined.unknownLunchRedemptions > 0 ||
          data.combined.unknownMorningRefreshmentRedemptions > 0 ||
          data.combined.unknownAfternoonRefreshmentRedemptions > 0) && (
          <p className="text-sm text-muted-foreground">
            Unknown (Pre-zone): lunch {data.combined.unknownLunchRedemptions}, morning{" "}
            {data.combined.unknownMorningRefreshmentRedemptions}, afternoon{" "}
            {data.combined.unknownAfternoonRefreshmentRedemptions} — included in combined totals
            only.
          </p>
        )}
      </CardContent>
    </Card>
  );
}