"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Html5Qrcode } from "html5-qrcode";

import { shouldIgnoreHeldQrPayload } from "@/lib/check-in-scanner-utils";
import {
  foodScannerIsSuccessfulRedemption,
  foodScannerServingTitle,
  foodScannerSuccessHeadline,
  type FoodScannerRedeemOutcome,
  type FoodScannerServing,
} from "@/lib/coupons/scanner-redeem-ui";
import { formatAttendanceDateLabel } from "@/lib/registration-attendance";
import { formatDateTimeKolkata } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/store/auth-store";

type RedeemResponse = {
  outcome: FoodScannerRedeemOutcome;
  meal?: "LUNCH" | "SNACKS";
  serving?: FoodScannerServing;
  recipientName?: string;
  designation?: string | null;
  institution?: string;
  redeemedAt?: string;
  redemptionDate?: string;
};

const SCANNER_ID = "food-coupon-scanner";

export function FoodCouponScanner() {
  const router = useRouter();
  const logout = useAuthStore((state) => state.logout);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const processingRef = useRef(false);
  const heldRef = useRef<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [result, setResult] = useState<RedeemResponse | { outcome: "network" } | null>(null);

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (!scanner) return;
    try {
      if (scanner.isScanning) await scanner.stop();
      scanner.clear();
    } catch {
      // The camera element is already gone.
    }
  }, []);

  const processPayload = useCallback(async (raw: string) => {
    const payload = raw.trim();
    if (!payload || processingRef.current) return;
    if (shouldIgnoreHeldQrPayload(heldRef.current, payload)) return;
    processingRef.current = true;
    heldRef.current = payload;
    try {
      const response = await fetch("/api/coupons/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qrPayload: payload }),
      });
      if (response.status === 401 || response.status === 403) {
        setResult({ outcome: "invalid", recipientName: "unauthorized" });
        return;
      }
      if (!response.ok && response.status >= 500) {
        heldRef.current = null;
        setResult({ outcome: "network" });
        return;
      }
      const body = (await response.json()) as RedeemResponse;
      setResult(body);
    } catch {
      heldRef.current = null;
      setResult({ outcome: "network" });
    } finally {
      processingRef.current = false;
    }
  }, []);

  const startScanner = useCallback(async () => {
    setCameraError(null);
    const element = document.getElementById(SCANNER_ID);
    if (!element) return;
    await stopScanner();
    const scanner = new Html5Qrcode(SCANNER_ID);
    scannerRef.current = scanner;
    const config = {
      fps: 10,
      qrbox: { width: Math.min(260, window.innerWidth - 48), height: 260 },
    };
    const onScan = (decoded: string) => {
      void processPayload(decoded);
    };
    try {
      await scanner.start({ facingMode: "environment" }, config, onScan, () => {});
    } catch {
      try {
        await scanner.start({ facingMode: "user" }, config, onScan, () => {});
      } catch {
        setCameraError("The camera could not be started. Allow camera access and try again.");
        await stopScanner();
      }
    }
  }, [processPayload, stopScanner]);

  useEffect(() => {
    void startScanner();
    return () => {
      void stopScanner();
    };
  }, [startScanner, stopScanner]);

  const success =
    result && result.outcome !== "network" ? foodScannerIsSuccessfulRedemption(result) : false;
  const duplicate = result?.outcome === "already_redeemed";
  const blocked = result?.outcome === "refreshment_blocked_hours";
  const meal = result && "meal" in result ? result.meal : undefined;
  const serving = result && "serving" in result ? result.serving : undefined;

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex max-w-lg items-center justify-between px-4 pt-4">
        <h1 className="text-lg font-semibold">Food coupons</h1>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            void logout().then(() => router.replace("/login"));
          }}
        >
          Sign out
        </Button>
      </div>
      <div className="mx-auto max-w-lg space-y-4 px-4 py-4">
        <div id={SCANNER_ID} className="overflow-hidden rounded-2xl border bg-black" />
        {cameraError ? <p className="text-sm text-destructive">{cameraError}</p> : null}
        {result ? (
          <ResultPanel
            result={result}
            success={success}
            duplicate={duplicate}
            blocked={blocked}
            meal={meal}
            serving={serving}
          />
        ) : null}
        <Button
          type="button"
          className="w-full"
          size="lg"
          onClick={() => {
            heldRef.current = null;
            setResult(null);
          }}
        >
          Scan next coupon
        </Button>
      </div>
    </div>
  );
}

function ResultPanel({
  result,
  success,
  duplicate,
  blocked,
  meal,
  serving,
}: {
  result: RedeemResponse | { outcome: "network" };
  success: boolean;
  duplicate: boolean;
  blocked: boolean;
  meal?: "LUNCH" | "SNACKS";
  serving?: RedeemResponse["serving"];
}) {
  if (result.outcome === "network") {
    return (
      <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-5 text-center">
        <p className="text-xl font-semibold">Could not reach the server</p>
        <p className="mt-2 text-sm text-muted-foreground">The coupon was not redeemed. Scan it again.</p>
      </div>
    );
  }
  if (result.outcome === "registration_qr") {
    return (
      <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-5 text-center">
        <p className="text-xl font-semibold">Entry pass</p>
        <p className="mt-2 text-sm">This is a registration QR, not a food coupon.</p>
      </div>
    );
  }
  if (result.outcome === "invalid" && result.recipientName === "unauthorized") {
    return (
      <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-5 text-center">
        <p className="text-xl font-semibold">Not allowed</p>
        <p className="mt-2 text-sm">This account cannot redeem food coupons.</p>
      </div>
    );
  }
  if (result.outcome === "invalid" || result.outcome === "unknown") {
    return (
      <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-5 text-center">
        <p className="text-xl font-semibold">
          {result.outcome === "unknown" ? "Coupon not issued" : "Invalid coupon"}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">This code cannot be redeemed here.</p>
      </div>
    );
  }
  if (blocked) {
    return (
      <div className="rounded-2xl border border-amber-500 bg-amber-50 p-5 text-center text-amber-950">
        <p className="text-2xl font-bold">{foodScannerSuccessHeadline(result, false)}</p>
        <p className="mt-2 text-sm">Refreshment is not served between 1:00 PM and 3:00 PM IST.</p>
      </div>
    );
  }
  const tone =
    meal === "SNACKS"
      ? "border-teal-600 bg-teal-50 text-teal-950"
      : "border-amber-500 bg-amber-50 text-amber-950";
  return (
    <div
      className={`rounded-2xl border-4 p-5 text-center ${
        success ? tone : duplicate ? "border-destructive bg-destructive/5" : tone
      }`}
    >
      <p className="text-2xl font-bold">{foodScannerSuccessHeadline(result, success)}</p>
      <p className="mt-2 text-2xl font-black tracking-wide">{foodScannerServingTitle(serving, meal)}</p>
      <p className="mt-3 text-xl font-semibold">{result.recipientName}</p>
      {result.designation ? <p className="text-base">{result.designation}</p> : null}
      <p className="text-base">{result.institution}</p>
      {result.redemptionDate ? (
        <p className="mt-3 text-sm">{formatAttendanceDateLabel(result.redemptionDate)}</p>
      ) : null}
      {result.redeemedAt ? (
        <p className="text-sm">
          {duplicate ? "Redeemed at " : ""}
          {formatDateTimeKolkata(result.redeemedAt)} IST
        </p>
      ) : null}
    </div>
  );
}