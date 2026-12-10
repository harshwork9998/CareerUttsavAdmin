import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  LUNCH_LOUNGE_ARTWORK_PATH,
  REFRESHMENT_PASS_ARTWORK_PATH,
} from "@/lib/server/coupons/coupon-artwork-paths";

/** Box coordinates: [left, top, rightExclusive, bottomExclusive] in canvas pixels. */
export type CouponBox = [number, number, number, number];

export type CouponTextStyle = {
  fontSize: number;
  minFontSize: number;
  maxLines: number;
  lineGapPx: number;
  fill: string;
};

export type CouponTextRegion = CouponTextStyle & {
  regionTop: number;
  regionBottom: number;
  maxWidth: number;
  centerX: number;
};

export type CouponMealLayout = {
  canvasWidth: number;
  canvasHeight: number;
  centerX: number;
  scanInstructionsTop: number;
  name: CouponTextRegion;
  detail: CouponTextRegion;
  qrBox: CouponBox;
  expectedBaseSha256: string;
  basePath: string;
};

type LayoutJson = {
  canvas: { width: number; height: number };
  styles: {
    name: {
      preferredPx: number;
      minPx: number;
      maxLines: number;
      lineGapPx: number;
      color: string;
    };
    detail: {
      preferredPx: number;
      minPx: number;
      maxLines: number;
      lineGapPx: number;
      color: string;
    };
  };
  templates: {
    lunch: {
      nameBox: CouponBox;
      detailBox: CouponBox;
      qrBox: CouponBox;
      scanTextTop: number;
      sha256: string;
    };
    refreshment: {
      nameBox: CouponBox;
      detailBox: CouponBox;
      qrBox: CouponBox;
      scanTextTop: number;
      sha256: string;
    };
  };
};

export const COUPON_LAYOUT_PATH = path.join(process.cwd(), "public", "coupons", "coupon-layout.json");

export const COUPON_ARTWORK_REFERENCE_WIDTH = 1600;

let cachedLayout: LayoutJson | null = null;

function loadLayoutJson(): LayoutJson {
  if (!cachedLayout) {
    const raw = readFileSync(COUPON_LAYOUT_PATH, "utf8");
    cachedLayout = JSON.parse(raw) as LayoutJson;
  }
  return cachedLayout;
}

function boxCenterX(box: CouponBox): number {
  return Math.floor((box[0] + box[2]) / 2);
}

function boxToTextRegion(box: CouponBox, style: LayoutJson["styles"]["name"]): CouponTextRegion {
  return {
    regionTop: box[1],
    regionBottom: box[3],
    maxWidth: box[2] - box[0],
    centerX: boxCenterX(box),
    fontSize: style.preferredPx,
    minFontSize: style.minPx,
    maxLines: style.maxLines,
    lineGapPx: style.lineGapPx,
    fill: style.color,
  };
}

function mealLayoutFromTemplate(
  template: LayoutJson["templates"]["lunch"],
  basePath: string,
  styles: LayoutJson["styles"]
): CouponMealLayout {
  const json = loadLayoutJson();
  return {
    canvasWidth: json.canvas.width,
    canvasHeight: json.canvas.height,
    centerX: Math.floor(json.canvas.width / 2),
    scanInstructionsTop: template.scanTextTop,
    name: boxToTextRegion(template.nameBox, styles.name),
    detail: boxToTextRegion(template.detailBox, styles.detail),
    qrBox: template.qrBox,
    expectedBaseSha256: template.sha256.toLowerCase(),
    basePath,
  };
}

export function layoutForMeal(meal: "LUNCH" | "SNACKS"): CouponMealLayout {
  const json = loadLayoutJson();
  if (json.canvas.width !== COUPON_ARTWORK_REFERENCE_WIDTH || json.canvas.height !== COUPON_ARTWORK_REFERENCE_WIDTH) {
    throw new Error(
      `coupon-layout.json canvas must be ${COUPON_ARTWORK_REFERENCE_WIDTH}×${COUPON_ARTWORK_REFERENCE_WIDTH}`
    );
  }
  if (meal === "LUNCH") {
    return mealLayoutFromTemplate(json.templates.lunch, LUNCH_LOUNGE_ARTWORK_PATH, json.styles);
  }
  return mealLayoutFromTemplate(json.templates.refreshment, REFRESHMENT_PASS_ARTWORK_PATH, json.styles);
}

export function qrPixelSizeForBox(box: CouponBox): number {
  const width = box[2] - box[0];
  const height = box[3] - box[1];
  const size = Math.min(width, height);
  if (size < 32) {
    throw new Error(`QR box too small: ${width}×${height}`);
  }
  return size;
}

export function qrPlacementInBox(box: CouponBox, pixelSize: number): { x: number; y: number; size: number } {
  const width = box[2] - box[0];
  const height = box[3] - box[1];
  if (pixelSize > width || pixelSize > height) {
    throw new Error(`QR size ${pixelSize} does not fit box ${width}×${height}`);
  }
  return {
    x: box[0] + Math.floor((width - pixelSize) / 2),
    y: box[1] + Math.floor((height - pixelSize) / 2),
    size: pixelSize,
  };
}

export function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export function assertBaseMatchesApproved(meal: "LUNCH" | "SNACKS", base: Buffer): void {
  const layout = layoutForMeal(meal);
  const hash = sha256Hex(base);
  if (hash !== layout.expectedBaseSha256) {
    throw new Error(
      `Approved ${meal} base checksum mismatch (got ${hash}, expected ${layout.expectedBaseSha256})`
    );
  }
}

/** @deprecated Typename kept for text layout; use CouponTextRegion. */
export type CouponArtworkLayout = CouponMealLayout;