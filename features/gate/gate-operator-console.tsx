"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { CheckCircle2, CircleX } from "lucide-react";

import {
  gateCardFromFailure,
  gateCardFromView,
  type GateCheckInCard,
} from "@/lib/gate/check-in-result";
import {
  decideGateScan,
  gateNextStudentQr,
  gateNextStudentSearch,
  gateScanProcessing,
  isCurrentGateSearch,
  noteGateScannerGap,
  type GateScanPhase,
} from "@/lib/gate/operator-workflow";
import { checkInRegistrationApi } from "@/lib/registrations-api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type GateMatch = {
  id: string;
  studentName: string;
  registrationNumber: string;
  phone: string;
  college: string;
  classLabel: string;
  status: string;
  checkedInToday: boolean;
};

type CheckInBody = { qrPayload?: string; registrationId?: string };

const SCANNER_ID = "gate-operator-scanner";

export function GateOperatorConsole({
  eventId,
  eventTitle,
}: {
  eventId: string;
  eventTitle?: string;
}) {
  const [mode, setMode] = useState<"qr" | "search">("qr");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [result, setResult] = useState<GateCheckInCard | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<GateMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolvedQuery, setResolvedQuery] = useState("");
  const [pending, setPending] = useState<GateMatch | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const startGeneration = useRef(0);
  const phaseRef = useRef<GateScanPhase>("ready");
  const heldRef = useRef<string | null>(null);
  const rearmRef = useRef(false);
  const gapRef = useRef(false);
  const requestRef = useRef(0);
  const lastBodyRef = useRef<CheckInBody | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const focusSearchRef = useRef(false);

  const releaseScanner = useCallback(async (scanner: Html5Qrcode | null) => {
    if (!scanner) return;
    try {
      if (scanner.isScanning) await scanner.stop();
    } catch {
      // already stopped
    }
    try {
      scanner.clear();
    } catch {
      // element already removed
    }
  }, []);

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    await releaseScanner(scanner);
    if (scannerRef.current) return;
    document.getElementById(SCANNER_ID)?.replaceChildren();
  }, [releaseScanner]);

  const runCheckIn = useCallback(
    async (body: CheckInBody) => {
      lastBodyRef.current = body;
      phaseRef.current = "processing";
      setCheckingIn(true);
      try {
        const view = await checkInRegistrationApi({ eventId, ...body });
        phaseRef.current = "result";
        setResult(gateCardFromView(view));
      } catch (error) {
        phaseRef.current = "result";
        setResult(gateCardFromFailure(error));
      } finally {
        setCheckingIn(false);
      }
    },
    [eventId]
  );

  const startScanner = useCallback(async () => {
    const generation = ++startGeneration.current;
    setCameraError(null);
    await stopScanner();
    if (generation !== startGeneration.current) return;
    const element = document.getElementById(SCANNER_ID);
    if (!element) return;
    const scanner = new Html5Qrcode(SCANNER_ID, false);
    scannerRef.current = scanner;
    const config = { fps: 8, qrbox: { width: 220, height: 220 } };
    const onScan = (decoded: string) => {
      const decision = decideGateScan({
        phase: phaseRef.current,
        payload: decoded,
        heldPayload: heldRef.current,
        rearm: rearmRef.current,
        sawGap: gapRef.current,
      });
      if (decision !== "submit") return;
      const processing = gateScanProcessing(decoded);
      phaseRef.current = processing.phase;
      heldRef.current = processing.heldPayload;
      rearmRef.current = processing.rearm;
      gapRef.current = processing.sawGap;
      void runCheckIn({ qrPayload: processing.heldPayload });
    };
    const onMiss = () => {
      if (noteGateScannerGap(rearmRef.current)) gapRef.current = true;
    };
    const abandonIfStale = async () => {
      if (generation === startGeneration.current) return false;
      if (scannerRef.current === scanner) scannerRef.current = null;
      await releaseScanner(scanner);
      return true;
    };
    try {
      await scanner.start({ facingMode: "environment" }, config, onScan, onMiss);
    } catch {
      if (await abandonIfStale()) return;
      try {
        await scanner.start({ facingMode: "user" }, config, onScan, onMiss);
      } catch {
        if (await abandonIfStale()) return;
        setCameraError("Camera permission was denied or the camera could not start.");
        await stopScanner();
        return;
      }
    }
    if (await abandonIfStale()) return;
  }, [releaseScanner, runCheckIn, stopScanner]);

  useEffect(() => {
    if (mode !== "qr") return;
    void startScanner();
    return () => {
      startGeneration.current += 1;
      void stopScanner();
    };
  }, [mode, startScanner, stopScanner]);

  useEffect(() => {
    if (mode !== "search" || result) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setMatches([]);
      setResolvedQuery("");
      return;
    }
    const requestId = ++requestRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      void fetch(
        `/api/registrations/check-in/search?eventId=${encodeURIComponent(eventId)}&q=${encodeURIComponent(trimmed)}`,
        { signal: controller.signal }
      )
        .then(async (response) => {
          if (!response.ok) throw new Error("Search failed");
          return (await response.json()) as { matches: GateMatch[] };
        })
        .then((body) => {
          if (!isCurrentGateSearch(requestId, requestRef.current)) return;
          setMatches(body.matches);
          setResolvedQuery(trimmed);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          if (isCurrentGateSearch(requestId, requestRef.current)) setMatches([]);
        })
        .finally(() => {
          if (isCurrentGateSearch(requestId, requestRef.current)) setSearching(false);
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [eventId, mode, query, result]);

  useEffect(() => {
    if (mode !== "search" || result || !focusSearchRef.current) return;
    focusSearchRef.current = false;
    searchInputRef.current?.focus();
  }, [mode, result]);

  const nextStudent = () => {
    if (mode === "search") {
      const next = gateNextStudentSearch();
      requestRef.current += 1;
      phaseRef.current = "ready";
      heldRef.current = next.heldPayload;
      rearmRef.current = false;
      gapRef.current = false;
      focusSearchRef.current = next.focusSearch;
      setQuery(next.query);
      setMatches(next.matches);
      setPending(next.pending);
      setResolvedQuery("");
      setSearching(next.searching);
      setResult(next.result);
      return;
    }
    const next = gateNextStudentQr(heldRef.current);
    phaseRef.current = next.phase;
    rearmRef.current = next.rearm;
    gapRef.current = next.sawGap;
    setResult(next.result);
  };

  const retryCheckIn = () => {
    const body = lastBodyRef.current;
    if (!body || !result?.retryable) return;
    void runCheckIn(body);
  };

  return (
    <div className="mx-auto max-w-lg space-y-3 overflow-x-hidden px-4 py-4">
      <div>
        <h1 className="text-lg font-semibold">Gate check-in</h1>
        {eventTitle ? <p className="text-sm text-muted-foreground">{eventTitle}</p> : null}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant={mode === "qr" ? "default" : "outline"}
          onClick={() => {
            setPending(null);
            setMode("qr");
          }}
        >
          Scan QR
        </Button>
        <Button
          type="button"
          variant={mode === "search" ? "default" : "outline"}
          onClick={() => {
            void stopScanner().then(() => setMode("search"));
          }}
        >
          Manual Search
        </Button>
      </div>
      {mode === "qr" ? (
        <div className="space-y-3">
          <div
            id={SCANNER_ID}
            className={
              result
                ? "hidden"
                : "mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-2xl bg-black [&_video]:!h-auto [&_video]:max-h-80 [&_video]:!w-full [&_video]:object-cover"
            }
          />
          {cameraError && !result ? (
            <p className="text-sm text-destructive">{cameraError}</p>
          ) : null}
          {checkingIn && !result ? (
            <p className="text-center text-sm font-medium">Checking in…</p>
          ) : null}
        </div>
      ) : result ? null : (
        <div className="space-y-3">
          <Input
            ref={searchInputRef}
            value={query}
            onChange={(event) => {
              setPending(null);
              setQuery(event.target.value);
            }}
            placeholder="Search by Pass ID, name or mobile number"
            className="h-12"
            autoComplete="off"
          />
          {searching ? <p className="text-sm text-muted-foreground">Searching…</p> : null}
          {!searching && resolvedQuery === query.trim() && matches.length === 0 ? (
            <p className="text-sm text-muted-foreground">No matching registration.</p>
          ) : null}
          <ul className="max-h-[50vh] space-y-2 overflow-y-auto">
            {matches.map((match) => (
              <li key={match.id} className="rounded-xl border p-3">
                <p className="font-medium">{match.studentName}</p>
                <p className="font-mono text-xs">{match.registrationNumber}</p>
                <p className="text-sm">{match.phone}</p>
                <p className="text-sm text-muted-foreground">
                  {match.college} · {match.classLabel}
                </p>
                <p className="text-sm">
                  {match.status}
                  {match.checkedInToday ? " · Checked in today" : ""}
                </p>
                <Button type="button" className="mt-2 h-11 w-full" onClick={() => setPending(match)}>
                  Check in
                </Button>
              </li>
            ))}
          </ul>
          {pending ? (
            <div className="rounded-xl border bg-muted/40 p-3">
              <p className="text-sm font-medium">Confirm check-in for {pending.studentName}?</p>
              <p className="text-sm">{pending.phone}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" onClick={() => setPending(null)}>
                  Back
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    const chosen = pending;
                    setPending(null);
                    void runCheckIn({ registrationId: chosen.id });
                  }}
                >
                  Confirm
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}
      {result ? (
        <div className="space-y-3">
          <GateResultCard card={result} />
          {result.retryable ? (
            <Button type="button" variant="outline" size="lg" className="h-12 w-full" onClick={retryCheckIn}>
              Retry
            </Button>
          ) : null}
          <Button type="button" size="lg" className="h-14 w-full text-base" onClick={nextStudent}>
            Next Student
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function GateResultCard({ card }: { card: GateCheckInCard }) {
  const rejected = card.tone !== "success";
  return (
    <div
      className={
        rejected
          ? "rounded-2xl border-4 border-red-700 bg-red-600 p-4 text-center text-white"
          : "rounded-2xl border-4 border-emerald-700 bg-emerald-600 p-4 text-center text-white"
      }
    >
      {rejected ? (
        <CircleX className="mx-auto mb-2 h-14 w-14" aria-hidden />
      ) : (
        <CheckCircle2 className="mx-auto mb-2 h-14 w-14" aria-hidden />
      )}
      <p className="text-2xl font-bold leading-tight">{card.heading}</p>
      {card.studentName ? <p className="mt-3 text-xl font-semibold">{card.studentName}</p> : null}
      {card.passId ? <p className="font-mono text-sm">{card.passId}</p> : null}
      {card.institution ? <p className="text-base">{card.institution}</p> : null}
      {card.classAndStream ? <p className="text-base">{card.classAndStream}</p> : null}
      {card.previousCheckIn ? <p className="mt-2 text-sm">Previous check-in: {card.previousCheckIn}</p> : null}
      <p className="mt-2 text-sm">{card.message}</p>
    </div>
  );
}
