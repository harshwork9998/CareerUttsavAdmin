import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { loadSync, type Font } from "opentype.js";
import QRCode from "qrcode";
import sharp from "sharp";

import type { FoodZone } from "@/lib/coupons/food-zone";
import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import {
  assertBaseMatchesApproved,
  COUPON_ARTWORK_REFERENCE_WIDTH,
  COUPON_LAYOUT_PATH,
  layoutForMealAndZone,
  qrPixelSizeForBox,
  qrPlacementInBox,
  type CouponMealLayout,
} from "@/lib/server/coupons/coupon-artwork-layout";
import { artworkPathForMealZone } from "@/lib/server/coupons/coupon-artwork-paths";
import { drawable, fitTextBlock, type FittedTextBlock } from "@/lib/server/coupons/coupon-text-layout";
import {
  EVENT_PASS_FONT_PATH,
  EVENT_PASS_QR_ERROR_CORRECTION,
  EVENT_PASS_QR_MARGIN_MODULES,
} from "@/lib/server/whatsapp/event-pass";

export { COUPON_ARTWORK_REFERENCE_WIDTH };

export type CouponImageInput = {
  meal: "LUNCH" | "SNACKS";
  foodZone: FoodZone;
  recipientName: string;
  designation?: string | null;
  institution: string;
  token: string;
};

const COUPON_DETAIL_FONT_PATH = path.join(
  process.cwd(),
  "public",
  "fonts",
  "LiberationSans-Regular.ttf"
);

let cachedNameFont: Font | null = null;
let cachedDetailFont: Font | null = null;

function nameFont(): Font {
  if (!cachedNameFont) cachedNameFont = loadSync(EVENT_PASS_FONT_PATH);
  return cachedNameFont;
}

function detailFont(): Font {
  if (!cachedDetailFont) cachedDetailFont = loadSync(COUPON_DETAIL_FONT_PATH);
  return cachedDetailFont;
}

function textPaths(
  face: Font,
  block: FittedTextBlock,
  centerX: number,
  fill: string
): string {
  return block.lines
    .map((line, index) => {
      const width = face.getAdvanceWidth(drawable(face, line), block.fontSize);
      const y = block.baselineStart + index * block.lineHeight;
      const pathData = face
        .getPath(drawable(face, line), centerX - width / 2, y, block.fontSize)
        .toPathData(2);
      if (!pathData) return "";
      return `<path d="${pathData}" fill="${fill}"/>`;
    })
    .filter(Boolean)
    .join("\n");
}

export function assertCouponArtworkAvailable(meal: "LUNCH" | "SNACKS", zone: FoodZone): void {
  const file = artworkPathForMealZone(meal, zone);
  if (!existsSync(file)) {
    throw new Error(`Missing approved food coupon artwork base: ${file}`);
  }
  if (!existsSync(COUPON_LAYOUT_PATH)) {
    throw new Error(`Missing approved coupon layout: ${COUPON_LAYOUT_PATH}`);
  }
  if (!existsSync(COUPON_DETAIL_FONT_PATH)) {
    throw new Error(`Missing coupon detail font: ${COUPON_DETAIL_FONT_PATH}`);
  }
  assertBaseMatchesApproved({ meal, zone, base: readFileSync(file) });
}

async function loadArtworkBase(meal: "LUNCH" | "SNACKS", zone: FoodZone): Promise<Buffer | null> {
  const file = artworkPathForMealZone(meal, zone);
  if (!existsSync(file)) return null;
  const buf = await readFile(file);
  assertBaseMatchesApproved({ meal, zone, base: buf });
  return buf;
}

export async function renderFoodCouponQrPng(token: string, pixelSize: number): Promise<Buffer> {
  return QRCode.toBuffer(foodCouponQrPayload(token), {
    errorCorrectionLevel: EVENT_PASS_QR_ERROR_CORRECTION,
    margin: EVENT_PASS_QR_MARGIN_MODULES,
    width: pixelSize,
    type: "png",
    color: { dark: "#000000", light: "#FFFFFF" },
  });
}

function buildDynamicSvg(input: CouponImageInput, layout: CouponMealLayout): string {
  const { canvasWidth } = layout;
  const nameBlock = fitTextBlock(nameFont(), input.recipientName, layout.name);
  const detailText = [input.designation, input.institution].filter(Boolean).join(" | ");
  const detailBlock = fitTextBlock(detailFont(), detailText, layout.detail);
  const paths = [
    textPaths(nameFont(), nameBlock, layout.name.centerX, layout.name.fill),
    textPaths(detailFont(), detailBlock, layout.detail.centerX, layout.detail.fill),
  ].join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasWidth}" viewBox="0 0 ${canvasWidth} ${canvasWidth}">
  ${paths}
</svg>`;
}

async function artworkDimensions(base: Buffer): Promise<{ width: number; height: number }> {
  const meta = await sharp(base).metadata();
  if (!meta.width || !meta.height) throw new Error("Coupon artwork base has no dimensions");
  if (meta.width !== meta.height) {
    throw new Error(`Coupon artwork must be square; got ${meta.width}×${meta.height}`);
  }
  if (meta.width !== COUPON_ARTWORK_REFERENCE_WIDTH) {
    throw new Error(
      `Coupon artwork must be ${COUPON_ARTWORK_REFERENCE_WIDTH}×${COUPON_ARTWORK_REFERENCE_WIDTH}; got ${meta.width}×${meta.height}`
    );
  }
  return { width: meta.width, height: meta.height };
}

export async function renderFoodCouponPng(input: CouponImageInput): Promise<Buffer> {
  const inProduction = process.env.NODE_ENV === "production";
  const artworkBase = await loadArtworkBase(input.meal, input.foodZone);
  if (inProduction && !artworkBase) {
    assertCouponArtworkAvailable(input.meal, input.foodZone);
  }
  if (!artworkBase) {
    throw new Error(`Missing approved coupon artwork base for ${input.meal} ${input.foodZone}`);
  }

  await artworkDimensions(artworkBase);
  const layout = layoutForMealAndZone(input.meal, input.foodZone);
  const qrSize = qrPixelSizeForBox(layout.qrBox);
  const qr = qrPlacementInBox(layout.qrBox, qrSize);
  if (qr.y + qr.size > layout.scanInstructionsTop) {
    throw new Error(
      `QR placement overlaps scan instructions for ${input.meal} (bottom=${qr.y + qr.size}, scanY=${layout.scanInstructionsTop})`
    );
  }
  const overlaySvg = buildDynamicSvg(input, layout);
  const [overlayLayer, qrPng] = await Promise.all([
    sharp(Buffer.from(overlaySvg)).png().toBuffer(),
    renderFoodCouponQrPng(input.token, qr.size),
  ]);

  return sharp(artworkBase)
    .composite([
      { input: overlayLayer, top: 0, left: 0 },
      { input: qrPng, top: qr.y, left: qr.x },
    ])
    .png()
    .toBuffer();
}

export async function getCouponQrPlacement(
  meal: "LUNCH" | "SNACKS",
  zone: FoodZone
): Promise<{
  width: number;
  height: number;
  qrX: number;
  qrY: number;
  qrSize: number;
}> {
  const base = await loadArtworkBase(meal, zone);
  if (!base) throw new Error("Artwork base missing");
  const { width } = await artworkDimensions(base);
  const layout = layoutForMealAndZone(meal, zone);
  const qrSize = qrPixelSizeForBox(layout.qrBox);
  const qr = qrPlacementInBox(layout.qrBox, qrSize);
  return {
    width,
    height: width,
    qrX: qr.x,
    qrY: qr.y,
    qrSize: qr.size,
  };
}