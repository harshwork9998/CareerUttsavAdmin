import { describe, expect, it } from "vitest";

import {
  BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL,
  fabricationSpecForStallSizeOption,
  fabricationWallLines,
} from "@/lib/partner-stall-fabrication";

describe("stall fabrication mapping", () => {
  it.each([
    ["6 (3x2)", "10", "6.5", 1],
    ["8 (4x2)", "12.5", "6.5", 1],
    ["12 (4x3)", "12.5", "10", 1],
    ["20 (5x4)", "16", "12.5", 2],
    ["24 (6x4)", "20", "12.5", 2],
  ] as const)("maps %s", (option, backFt, sideFt, sideQty) => {
    const spec = fabricationSpecForStallSizeOption(option);
    expect(spec).not.toBeNull();
    expect(spec!.backWall.heightFt).toBe("8");
    expect(spec!.sideWall.heightFt).toBe("8");
    expect(spec!.backWall.widthFt).toBe(backFt);
    expect(spec!.sideWall.widthFt).toBe(sideFt);
    expect(spec!.sideWall.quantity).toBe(sideQty);
    expect(fabricationWallLines(spec!).length).toBe(2);
  });

  it("uses the canonical public stall layout URL", () => {
    expect(BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL).toBe(
      "https://careeruttsav.in/downloads/Career-Uttsav-Bengaluru-2026-Stall-Layout.pdf"
    );
  });
});