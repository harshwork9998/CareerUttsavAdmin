export type GateScanPhase = "ready" | "processing" | "result";

export type GateScanInput = {
  phase: GateScanPhase;
  payload: string;
  heldPayload: string | null;
  rearm: boolean;
  sawGap: boolean;
};

export function decideGateScan(input: GateScanInput): "ignore" | "submit" {
  const payload = input.payload.trim();
  if (!payload || input.phase !== "ready") return "ignore";
  const sameCode = input.heldPayload !== null && input.heldPayload === payload;
  if (sameCode && !(input.rearm && input.sawGap)) return "ignore";
  return "submit";
}

export function gateScanProcessing(payload: string): {
  phase: "processing";
  heldPayload: string;
  rearm: false;
  sawGap: false;
} {
  return {
    phase: "processing",
    heldPayload: payload.trim(),
    rearm: false,
    sawGap: false,
  };
}

export function gateScanResult(): { phase: "result" } {
  return { phase: "result" };
}

/** Next Student keeps the camera instance and requires the previous QR to leave the frame. */
export function gateNextStudentQr(heldPayload: string | null): {
  phase: "ready";
  result: null;
  rearm: boolean;
  sawGap: false;
  heldPayload: string | null;
  camera: "keep";
  mode: "qr";
} {
  return {
    phase: "ready",
    result: null,
    rearm: heldPayload !== null,
    sawGap: false,
    heldPayload,
    camera: "keep",
    mode: "qr",
  };
}

export function noteGateScannerGap(rearm: boolean): boolean {
  return rearm;
}

export function gateNextStudentSearch(): {
  mode: "search";
  query: "";
  matches: never[];
  pending: null;
  result: null;
  searching: false;
  focusSearch: true;
  camera: "stopped";
  heldPayload: null;
} {
  return {
    mode: "search",
    query: "",
    matches: [],
    pending: null,
    result: null,
    searching: false,
    focusSearch: true,
    camera: "stopped",
    heldPayload: null,
  };
}

export function isCurrentGateSearch(requestId: number, currentId: number): boolean {
  return requestId === currentId;
}
