"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { Html5Qrcode } from "html5-qrcode";
import { CheckCircle2, CircleX } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { shouldIgnoreHeldQrPayload } from "@/lib/check-in-scanner-utils";
import type { FoodZone } from "@/lib/coupons/food-zone";
import {
  foodScannerIsErrorPanel,
  foodScannerIsSuccessfulRedemption,
  foodScannerServingTitle,
  foodScannerSuccessHeadline,
  foodScannerWrongZoneDetail,
  type FoodScannerRedeemOutcome,
  type FoodScannerServing,
} from "@/lib/coupons/scanner-redeem-ui";
import { formatAttendanceDateLabel } from "@/lib/registration-attendance";
import { formatDateTimeKolkata } from "@/lib/utils";
import { foodManualNextRecipient, type FoodSearchResult } from "@/lib/coupons/food-manual-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  message?: string;
  recipientZone?: FoodZone;
  unlimited?: boolean;
};

type ManualSearchState = Omit<ReturnType<typeof foodManualNextRecipient>, "result"> & {
  result: RedeemResponse | { outcome: "network" } | null;
};

const SCANNER_ID = "food-coupon-scanner";

export function FoodCouponScanner() {
  const router = useRouter();
  const logout = useAuthStore((state) => state.logout);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const processingRef = useRef(false);
  const heldRef = useRef<string | null>(null);
  const rearmRef = useRef(false);
  const gapRef = useRef(false);
  const actionKeyRef = useRef<string | null>(null);
  const lastPayloadRef = useRef<string | null>(null);
  const retryRef = useRef(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [result, setResult] = useState<RedeemResponse | { outcome: "network" } | null>(null);
  const [mode, setMode] = useState<"qr" | "search">("qr");
  const [manual, setManual] = useState<ManualSearchState>(foodManualNextRecipient());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchRequestRef = useRef(0);
  const manualKeyRef = useRef<string | null>(null);
  const manualBusyRef = useRef(false);

  const scannerContext = useQuery({
    queryKey: ["food-scanner-context"],
    queryFn: async () => {
      const response = await fetch("/api/coupons/scanner-context");
      if (!response.ok) throw new Error("context");
      return (await response.json()) as {
        foodOperatorZoneLabel: string | null;
        foodOperatorZone: FoodZone | null;
        foodCouponsEnabled?: boolean;
      };
    },
  });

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
    const sameCode = shouldIgnoreHeldQrPayload(heldRef.current, payload);
    if (sameCode && !(rearmRef.current && gapRef.current)) return;
    processingRef.current = true;
    const nextKey =
      retryRef.current && lastPayloadRef.current === payload && actionKeyRef.current
        ? actionKeyRef.current
        : crypto.randomUUID();
    retryRef.current = false;
    actionKeyRef.current = nextKey;
    lastPayloadRef.current = payload;
    heldRef.current = payload;
    rearmRef.current = false;
    gapRef.current = false;
    try {
      const response = await fetch("/api/coupons/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qrPayload: payload, idempotencyKey: nextKey }),
      });
      if (response.status === 401 || response.status === 403) {
        setResult({ outcome: "invalid", recipientName: "unauthorized" });
        return;
      }
      if (!response.ok && response.status >= 500) {
        heldRef.current = null;
        retryRef.current = true;
        setResult({ outcome: "network" });
        return;
      }
      const body = (await response.json()) as RedeemResponse;
      setResult(body);
    } catch {
      heldRef.current = null;
      retryRef.current = true;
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
      await scanner.start({ facingMode: "environment" }, config, onScan, () => {
        if (rearmRef.current) gapRef.current = true;
      });
    } catch {
      try {
        await scanner.start({ facingMode: "user" }, config, onScan, () => {
          if (rearmRef.current) gapRef.current = true;
        });
      } catch {
        setCameraError("The camera could not be started. Allow camera access and try again.");
        await stopScanner();
      }
    }
  }, [processPayload, stopScanner]);

  const couponsDisabled = scannerContext.data?.foodCouponsEnabled === false;

  useEffect(() => {
    if (couponsDisabled || mode !== "qr") {
      void stopScanner();
      return;
    }
    void startScanner();
    return () => {
      void stopScanner();
    };
  }, [couponsDisabled, mode, startScanner, stopScanner]);

  useEffect(() => {
    if (mode !== "search" || manual.result || !manual.focusSearch) return;
    searchInputRef.current?.focus();
  }, [mode, manual.focusSearch, manual.result]);

  useEffect(() => {
    if (mode !== "search" || manual.result) return;
    const query = manual.query.trim();
    if (query.length < 2) {
      setManual((current) => ({ ...current, results: [] }));
      return;
    }
    const requestId = ++searchRequestRef.current;
    const timer = window.setTimeout(() => {
      void fetch(`/api/coupons/search?q=${encodeURIComponent(query)}`)
        .then((response) => response.json())
        .then((body: { results?: FoodSearchResult[] }) => {
          if (requestId !== searchRequestRef.current) return;
          setManual((current) =>
            current.query.trim() === query ? { ...current, results: body.results ?? [] } : current
          );
        })
        .catch(() => {
          if (requestId === searchRequestRef.current) {
            setManual((current) => ({ ...current, results: [] }));
          }
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [manual.query, mode, manual.result]);

  const success =
    result && result.outcome !== "network" ? foodScannerIsSuccessfulRedemption(result) : false;
  const errorPanel =
    result && result.outcome !== "network" ? foodScannerIsErrorPanel(result) : result?.outcome === "network";
  const duplicate = result?.outcome === "already_redeemed";
  const meal = result && "meal" in result ? result.meal : undefined;
  const serving = result && "serving" in result ? result.serving : undefined;
  const zoneLabel = scannerContext.data?.foodOperatorZoneLabel;

  if (couponsDisabled) {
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
        <p className="mx-auto max-w-lg px-4 py-8 text-base font-medium">
          Digital food coupons are disabled. Please use physical passes.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex max-w-lg items-center justify-between px-4 pt-4">
        <div>
          <h1 className="text-lg font-semibold">Food coupons</h1>
          <p className="text-sm text-muted-foreground">
            Your zone:{" "}
            <span className="font-semibold text-foreground">
              {zoneLabel ?? (scannerContext.isLoading ? "Loading…" : "Not assigned")}
            </span>
          </p>
        </div>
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
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant={mode === "qr" ? "default" : "outline"} onClick={() => setMode("qr")}>
            Scan QR
          </Button>
          <Button
            type="button"
            variant={mode === "search" ? "default" : "outline"}
            onClick={() => {
              setMode("search");
              setResult(null);
            }}
          >
            Manual Search
          </Button>
        </div>
        <div id={SCANNER_ID} className={mode === "qr" ? "overflow-hidden rounded-2xl border bg-black" : "hidden"} />
        {mode === "qr" && cameraError ? <p className="text-sm text-destructive">{cameraError}</p> : null}
        {mode === "search" ? (
          <ManualSearch
            inputRef={searchInputRef}
            manual={manual}
            onQuery={(query) => {
              searchRequestRef.current += 1;
              setManual((current) => ({
                ...current,
                query,
                selectedMobile: null,
                pendingMeal: null,
                result: null,
                focusSearch: false,
              }));
            }}
            onSelect={(mobile) =>
              setManual((current) => ({
                ...current,
                selectedMobile: mobile,
                pendingMeal: null,
              }))
            }
            onMeal={(meal) => setManual((current) => ({ ...current, pendingMeal: meal }))}
            onConfirm={() => {
              const selected = manual.results.find((row) => row.mobileLast10 === manual.selectedMobile);
              if (!selected || !manual.pendingMeal || manualBusyRef.current) return;
              manualBusyRef.current = true;
              const key = manualKeyRef.current ?? crypto.randomUUID();
              manualKeyRef.current = key;
              void fetch("/api/coupons/redeem-manual", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  mobileLast10: selected.mobileLast10,
                  meal: manual.pendingMeal,
                  idempotencyKey: key,
                }),
              })
                .then(async (response) => {
                  if (!response.ok && response.status >= 500) {
                    setManual((current) => ({ ...current, result: { outcome: "network" } }));
                    return;
                  }
                  const body = (await response.json()) as RedeemResponse;
                  manualKeyRef.current = null;
                  setManual((current) => ({ ...current, result: body, pendingMeal: null }));
                })
                .catch(() => {
                  setManual((current) => ({ ...current, result: { outcome: "network" } }));
                })
                .finally(() => {
                  manualBusyRef.current = false;
                });
            }}
            onNext={() => {
              searchRequestRef.current += 1;
              manualKeyRef.current = null;
              setManual({ ...foodManualNextRecipient(), focusSearch: true });
            }}
          />
        ) : null}
        {mode === "qr" && result ? (
          <ResultPanel
            result={result}
            success={success}
            errorPanel={Boolean(errorPanel)}
            duplicate={duplicate}
            meal={meal}
            serving={serving}
          />
        ) : null}
        {mode === "qr" ? <Button
          type="button"
          className="w-full"
          size="lg"
          onClick={() => {
            rearmRef.current = true;
            gapRef.current = false;
            actionKeyRef.current = null;
            retryRef.current = false;
            setResult(null);
          }}
        >
          {result && "unlimited" in result && result.unlimited ? "Scan another serving" : "Scan next coupon"}
        </Button> : null}
      </div>
    </div>
  );
}

function ResultPanel({
  result,
  success,
  errorPanel,
  duplicate,
  meal,
  serving,
}: {
  result: RedeemResponse | { outcome: "network" };
  success: boolean;
  errorPanel: boolean;
  duplicate: boolean;
  meal?: "LUNCH" | "SNACKS";
  serving?: RedeemResponse["serving"];
}) {
  if (result.outcome === "network") {
    return (
      <div className="rounded-2xl border-4 border-red-700 bg-red-600 p-5 text-center text-white">
        <CircleX className="mx-auto mb-2 h-10 w-10" aria-hidden />
        <p className="text-xl font-semibold">Could not reach the server</p>
        <p className="mt-2 text-sm text-red-50">The coupon was not redeemed. Scan it again.</p>
      </div>
    );
  }

  if (result.outcome === "invalid" && result.recipientName === "unauthorized") {
    return (
      <div className="rounded-2xl border-4 border-red-700 bg-red-600 p-5 text-center text-white">
        <CircleX className="mx-auto mb-2 h-10 w-10" aria-hidden />
        <p className="text-xl font-semibold">Not allowed</p>
        <p className="mt-2 text-sm">This account cannot redeem food coupons.</p>
      </div>
    );
  }

  if (errorPanel) {
    const wrongZone = result.outcome === "wrong_zone";
    const headline = foodScannerSuccessHeadline(result, false);
    return (
      <div className="rounded-2xl border-4 border-red-700 bg-red-600 p-5 text-center text-white">
        <CircleX className="mx-auto mb-2 h-10 w-10" aria-hidden />
        <p className="text-2xl font-bold">{headline}</p>
        {wrongZone ? (
          <p className="mt-3 text-xl font-black">
            {foodScannerWrongZoneDetail(result.recipientZone) ?? result.message}
          </p>
        ) : null}
        {result.outcome === "operator_unassigned" ? (
          <p className="mt-2 text-sm">{result.message}</p>
        ) : null}
        {result.outcome === "refreshment_blocked_hours" ? (
          <p className="mt-2 text-sm">Refreshment is not served from 12:30 PM until 3:00 PM IST.</p>
        ) : null}
        {(result.outcome === "invalid" || result.outcome === "unknown" || result.outcome === "not_issued" || result.outcome === "revoked") && (
          <p className="mt-2 text-sm">
            {result.outcome === "not_issued"
              ? "Coupon not issued. Please contact the administrator."
              : result.outcome === "revoked"
                ? "This coupon is no longer valid."
                : result.outcome === "unknown"
                  ? "This number has no active coupon."
                  : "Invalid QR code."}
          </p>
        )}
        {result.outcome === "registration_qr" ? (
          <p className="mt-2 text-sm">This is a registration QR, not a food coupon.</p>
        ) : null}
        {duplicate && result.recipientName ? (
          <>
            <p className="mt-3 text-xl font-semibold">{result.recipientName}</p>
            {result.redemptionDate ? (
              <p className="text-sm">{formatAttendanceDateLabel(result.redemptionDate)}</p>
            ) : null}
          </>
        ) : null}
      </div>
    );
  }

  if (result.outcome === "organizer_cooldown") {
    return (
      <div className="rounded-2xl border-4 border-amber-700 bg-amber-500 p-5 text-center text-amber-950">
        <p className="text-2xl font-bold">Wait before another serving</p>
        <p className="mt-2 text-sm">
          {result.message ?? "This coupon was just redeemed. Start a new scan before serving again."}
        </p>
        {result.recipientName ? <p className="mt-3 text-xl font-semibold">{result.recipientName}</p> : null}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border-4 border-emerald-700 bg-emerald-600 p-5 text-center text-white">
      <CheckCircle2 className="mx-auto mb-2 h-10 w-10" aria-hidden />
      <p className="text-2xl font-bold">{foodScannerSuccessHeadline(result, success)}</p>
      <p className="mt-2 text-2xl font-black tracking-wide">{foodScannerServingTitle(serving, meal)}</p>
      <p className="mt-3 text-xl font-semibold">{result.recipientName}</p>
      {result.unlimited ? (
        <p className="mt-2 text-sm font-semibold uppercase tracking-wide">Unlimited</p>
      ) : null}
      {result.designation ? <p className="text-base">{result.designation}</p> : null}
      <p className="text-base">{result.institution}</p>
      {result.redemptionDate ? (
        <p className="mt-3 text-sm">{formatAttendanceDateLabel(result.redemptionDate)}</p>
      ) : null}
      {result.redeemedAt ? (
        <p className="text-sm">{formatDateTimeKolkata(result.redeemedAt)} IST</p>
      ) : null}
    </div>
  );
}

function ManualSearch({
  inputRef,
  manual,
  onQuery,
  onSelect,
  onMeal,
  onConfirm,
  onNext,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  manual: ManualSearchState;
  onQuery: (query: string) => void;
  onSelect: (mobile: string) => void;
  onMeal: (meal: "LUNCH" | "SNACKS") => void;
  onConfirm: () => void;
  onNext: () => void;
}) {
  const selected = manual.results.find((row) => row.mobileLast10 === manual.selectedMobile) ?? null;
  if (manual.result) {
    const success = manual.result.outcome === "redeemed";
    const network = manual.result.outcome === "network";
    return (
      <div className="space-y-3">
        {network ? (
          <div className="rounded-2xl border-4 border-amber-700 bg-amber-50 p-4 text-amber-950">
            <p className="text-lg font-semibold">Connection problem</p>
            <p className="text-sm">The redemption was not confirmed. Retry uses the same confirmation.</p>
            <Button type="button" className="mt-3 h-12 w-full" onClick={onConfirm}>
              Retry
            </Button>
          </div>
        ) : success ? (
          <div className="rounded-2xl border-4 border-emerald-700 bg-emerald-600 p-5 text-center text-white">
            <p className="text-2xl font-bold">Redeemed</p>
            <p className="mt-2 text-xl font-semibold">
              {"recipientName" in manual.result ? manual.result.recipientName : ""}
            </p>
            <p>{"institution" in manual.result ? manual.result.institution : ""}</p>
          </div>
        ) : (
          <div className="rounded-2xl border-4 border-red-700 bg-red-600 p-5 text-center text-white">
            <p className="text-xl font-bold">
              {"message" in manual.result && manual.result.message
                ? manual.result.message
                : manual.result.outcome === "not_issued"
                  ? "Coupon not issued. Please contact the administrator."
                  : "Not redeemed"}
            </p>
          </div>
        )}
        <Button type="button" className="h-14 w-full text-base" onClick={onNext}>
          Next Recipient
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <Input
        ref={inputRef}
        value={manual.query}
        placeholder="Name or mobile number"
        onChange={(event) => onQuery(event.target.value)}
      />
      {manual.results.map((row) => (
        <button
          key={row.mobileLast10}
          type="button"
          className={`w-full rounded-xl border p-3 text-left ${
            row.mobileLast10 === manual.selectedMobile ? "border-emerald-700 bg-emerald-50" : ""
          }`}
          onClick={() => onSelect(row.mobileLast10)}
        >
          <p className="font-semibold">{row.name}</p>
          <p className="font-mono text-sm">{row.mobileNumber}</p>
          <p className="text-sm">{row.institution}</p>
          <p className="text-sm">{row.designation}</p>
          <p className="text-sm">{row.foodZoneLabel}</p>
          <p className="text-sm">Lunch: {row.lunch.label}</p>
          <p className="text-sm">Refreshments: {row.refreshments.label}</p>
        </button>
      ))}
      {selected && manual.pendingMeal ? (
        <div className="rounded-xl border p-3 text-sm">
          <p className="font-semibold">
            Confirm {manual.pendingMeal === "LUNCH" ? "Lunch" : "Refreshments"}
          </p>
          <p>{selected.name}</p>
          <p>{selected.institution}</p>
          <Button type="button" className="mt-3 h-12 w-full" onClick={onConfirm}>
            Confirm redemption
          </Button>
        </div>
      ) : selected ? (
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" onClick={() => onMeal("LUNCH")}>
            Lunch
          </Button>
          <Button type="button" variant="outline" onClick={() => onMeal("SNACKS")}>
            Refreshments
          </Button>
        </div>
      ) : null}
    </div>
  );
}