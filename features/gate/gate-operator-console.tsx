"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";

import { shouldIgnoreHeldQrPayload } from "@/lib/check-in-scanner-utils";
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
  const [resultText, setResultText] = useState("");
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<GateMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolvedQuery, setResolvedQuery] = useState("");
  const [pending, setPending] = useState<GateMatch | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const startGeneration = useRef(0);
  const busyRef = useRef(false);
  const heldRef = useRef<string | null>(null);
  const requestRef = useRef(0);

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

  const checkIn = useCallback(
    async (body: { qrPayload?: string; registrationId?: string }) => {
      try {
        const view = await checkInRegistrationApi({ eventId, ...body });
        setResultText(`${view.studentName ?? "Student"} checked in. ${view.registrationNumber ?? ""}`);
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Check-in failed";
        setResultText(message);
        return false;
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
      const payload = decoded.trim();
      if (!payload || busyRef.current || shouldIgnoreHeldQrPayload(heldRef.current, payload)) return;
      busyRef.current = true;
      heldRef.current = payload;
      void checkIn({ qrPayload: payload }).finally(() => {
        busyRef.current = false;
      });
    };
    const abandonIfStale = async () => {
      if (generation === startGeneration.current) return false;
      if (scannerRef.current === scanner) scannerRef.current = null;
      await releaseScanner(scanner);
      return true;
    };
    try {
      await scanner.start({ facingMode: "environment" }, config, onScan, () => {});
    } catch {
      if (await abandonIfStale()) return;
      try {
        await scanner.start({ facingMode: "user" }, config, onScan, () => {});
      } catch {
        if (await abandonIfStale()) return;
        setCameraError("Camera permission was denied or the camera could not start.");
        await stopScanner();
        return;
      }
    }
    if (await abandonIfStale()) return;
  }, [checkIn, releaseScanner, stopScanner]);

  useEffect(() => {
    if (mode !== "qr") return;
    void startScanner();
    return () => {
      startGeneration.current += 1;
      void stopScanner();
    };
  }, [mode, startScanner, stopScanner]);

  useEffect(() => {
    if (mode !== "search") return;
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
          if (requestId !== requestRef.current) return;
          setMatches(body.matches);
          setResolvedQuery(trimmed);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          if (requestId === requestRef.current) setMatches([]);
        })
        .finally(() => {
          if (requestId === requestRef.current) setSearching(false);
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [eventId, mode, query]);

  return (
    <div className="mx-auto max-w-lg space-y-4 overflow-x-hidden px-4 py-4">
      <div>
        <h1 className="text-lg font-semibold">Gate check-in</h1>
        {eventTitle ? <p className="text-sm text-muted-foreground">{eventTitle}</p> : null}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant={mode === "qr" ? "default" : "outline"}
          onClick={() => {
            setMode("qr");
            setPending(null);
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
            className="mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-2xl bg-black [&_video]:!h-auto [&_video]:max-h-80 [&_video]:!w-full [&_video]:object-cover"
          />
          {cameraError ? <p className="text-sm text-destructive">{cameraError}</p> : null}
          {resultText ? <p className="rounded-xl border p-3 text-sm">{resultText}</p> : null}
          <Button
            type="button"
            className="w-full"
            onClick={() => {
              heldRef.current = null;
              setResultText("");
            }}
          >
            Ready for next student
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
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
                    void checkIn({ registrationId: chosen.id });
                  }}
                >
                  Confirm
                </Button>
              </div>
            </div>
          ) : null}
          {resultText ? <p className="rounded-xl border p-3 text-sm">{resultText}</p> : null}
        </div>
      )}
    </div>
  );
}
