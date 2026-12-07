import { STALL_SIZE_OPTIONS } from "@/constants/partner-deliverables";
import type { PartnerDeliverable, PartnerEventPartnership } from "@/types";

export const BENGALURU_2026_EVENT_ID = "evt-001";

export const BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL =
  "https://careeruttsav.in/downloads/Career-Uttsav-Bengaluru-2026-Stall-Layout.pdf";

export type StallFabricationWallSpec = {
  label: "Back wall" | "Side wall" | "Side walls";
  widthFt: string;
  heightFt: "8";
  quantity: number;
};

export type StallFabricationSpec = {
  stallSizeOption: string;
  dimensionsLabel: string;
  areaLabel: string;
  backWall: StallFabricationWallSpec;
  sideWall: StallFabricationWallSpec;
};

const FABRICATION_BY_SIZE_OPTION: Record<string, StallFabricationSpec> = {
  "6 (3x2)": {
    stallSizeOption: "6 (3x2)",
    dimensionsLabel: "3 × 2 m",
    areaLabel: "6 m²",
    backWall: { label: "Back wall", widthFt: "10", heightFt: "8", quantity: 1 },
    sideWall: { label: "Side wall", widthFt: "6.5", heightFt: "8", quantity: 1 },
  },
  "8 (4x2)": {
    stallSizeOption: "8 (4x2)",
    dimensionsLabel: "4 × 2 m",
    areaLabel: "8 m²",
    backWall: { label: "Back wall", widthFt: "12.5", heightFt: "8", quantity: 1 },
    sideWall: { label: "Side wall", widthFt: "6.5", heightFt: "8", quantity: 1 },
  },
  "12 (4x3)": {
    stallSizeOption: "12 (4x3)",
    dimensionsLabel: "4 × 3 m",
    areaLabel: "12 m²",
    backWall: { label: "Back wall", widthFt: "12.5", heightFt: "8", quantity: 1 },
    sideWall: { label: "Side wall", widthFt: "10", heightFt: "8", quantity: 1 },
  },
  "20 (5x4)": {
    stallSizeOption: "20 (5x4)",
    dimensionsLabel: "5 × 4 m",
    areaLabel: "20 m²",
    backWall: { label: "Back wall", widthFt: "16", heightFt: "8", quantity: 1 },
    sideWall: { label: "Side walls", widthFt: "12.5", heightFt: "8", quantity: 2 },
  },
  "24 (6x4)": {
    stallSizeOption: "24 (6x4)",
    dimensionsLabel: "6 × 4 m",
    areaLabel: "24 m²",
    backWall: { label: "Back wall", widthFt: "20", heightFt: "8", quantity: 1 },
    sideWall: { label: "Side walls", widthFt: "12.5", heightFt: "8", quantity: 2 },
  },
};

export function normalizeStallSizeOption(option: string | undefined | null): string | null {
  const trimmed = option?.trim();
  if (!trimmed) return null;
  const match = STALL_SIZE_OPTIONS.find(
    (value) => value.toLowerCase() === trimmed.toLowerCase()
  );
  return match ?? null;
}

export function defaultStallSizeOptionForPartnership(
  partnership: PartnerEventPartnership
): string | null {
  const deliverable = (partnership.deliverables ?? []).find(
    (row) => row.key === "stallSize" && row.included
  );
  return normalizeStallSizeOption(deliverable?.option);
}

export function fabricationSpecForStallSizeOption(
  option: string
): StallFabricationSpec | null {
  const normalized = normalizeStallSizeOption(option);
  if (!normalized) return null;
  return FABRICATION_BY_SIZE_OPTION[normalized] ?? null;
}

export function fabricationWallLines(spec: StallFabricationSpec): string[] {
  const wallLine = (wall: StallFabricationWallSpec) =>
    `${wall.label}: ${wall.widthFt}ft × ${wall.heightFt}ft (${wall.quantity} wall${wall.quantity === 1 ? "" : "s"})`;
  return [wallLine(spec.backWall), wallLine(spec.sideWall)];
}

export function fabricationSummaryText(spec: StallFabricationSpec): string {
  return fabricationWallLines(spec).join("\n");
}

export function resolveStallFabrication(input: {
  partnership: PartnerEventPartnership;
  stallSizeOption?: string | null;
}): StallFabricationSpec | null {
  const override = normalizeStallSizeOption(input.stallSizeOption ?? undefined);
  const base =
    override ??
    defaultStallSizeOptionForPartnership(input.partnership) ??
    normalizeStallSizeOption(
      (input.partnership.deliverables ?? []).find((d) => d.key === "stallSize")?.option
    );
  if (!base) return null;
  return fabricationSpecForStallSizeOption(base);
}