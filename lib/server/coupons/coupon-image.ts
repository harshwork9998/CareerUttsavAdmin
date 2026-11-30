import { readFile } from "node:fs/promises";

import { loadSync, type Font } from "opentype.js";
import QRCode from "qrcode";
import sharp from "sharp";

import { foodCouponQrPayload } from "@/lib/coupons/food-coupon";
import {
  EVENT_PASS_FONT_PATH,
  EVENT_PASS_LOGO_PATH,
  EVENT_PASS_QR_ERROR_CORRECTION,
  EVENT_PASS_QR_MARGIN_MODULES,
} from "@/lib/server/whatsapp/event-pass";

export const COUPON_IMAGE_WIDTH = 1080;
export const COUPON_IMAGE_HEIGHT = 1350;
export const COUPON_QR_SIZE = 640;
export const COUPON_QR_X = Math.round((COUPON_IMAGE_WIDTH - COUPON_QR_SIZE) / 2);
export const COUPON_QR_Y = 600;

const NAVY = "#0E1848";
const INK = "#1A2344";

export type CouponImageInput = {
  meal: "LUNCH" | "SNACKS";
  recipientName: string;
  designation?: string | null;
  institution: string;
  token: string;
};

let cachedFont: Font | null = null;

function font(): Font {
  if (!cachedFont) cachedFont = loadSync(EVENT_PASS_FONT_PATH);
  return cachedFont;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function drawable(value: string): string {
  const face = font();
  let result = "";
  for (const char of value) {
    const glyph = face.charToGlyph(char);
    result += glyph.unicode === undefined ? "" : char;
  }
  return result.trim();
}

function outlined(value: string, x: number, y: number, fontSize: number, fill: string): string {
  const text = drawable(value);
  if (!text) return "";
  const face = font();
  const width = face.getAdvanceWidth(text, fontSize);
  const path = face.getPath(text, x - width / 2, y, fontSize).toPathData(2);
  if (!path) return "";
  return `<path data-coupon-text="${escapeXml(text)}" d="${path}" fill="${fill}"/>`;
}

function wrap(value: string, maxChars: number): string[] {
  const words = drawable(value).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

export async function renderFoodCouponQrPng(token: string): Promise<Buffer> {
  return QRCode.toBuffer(foodCouponQrPayload(token), {
    errorCorrectionLevel: EVENT_PASS_QR_ERROR_CORRECTION,
    margin: EVENT_PASS_QR_MARGIN_MODULES,
    width: COUPON_QR_SIZE,
    type: "png",
    color: { dark: "#000000", light: "#FFFFFF" },
  });
}

export async function renderFoodCouponPng(input: CouponImageInput): Promise<Buffer> {
  const heading = input.meal === "LUNCH" ? "LUNCH COUPON" : "SNACKS COUPON";
  const name = wrap(input.recipientName, 32)[0] ?? "";
  const designation = wrap(input.designation ?? "", 40)[0] ?? "";
  const institution = wrap(input.institution, 40)[0] ?? "";
  const parts = [
    outlined("Career Uttsav", 540, 250, 42, NAVY),
    outlined(heading, 540, 330, 64, NAVY),
    outlined(name, 540, 410, 36, INK),
    outlined(designation, 540, 460, 28, INK),
    outlined(institution, 540, 520, 28, INK),
    outlined("This coupon can be redeemed once per day.", 540, 1310, 26, INK),
  ];

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${COUPON_IMAGE_WIDTH}" height="${COUPON_IMAGE_HEIGHT}" viewBox="0 0 ${COUPON_IMAGE_WIDTH} ${COUPON_IMAGE_HEIGHT}">
  <rect width="100%" height="100%" fill="#FFFFFF"/>
  <rect x="48" y="48" width="984" height="1254" rx="28" fill="none" stroke="#0E1848" stroke-width="4"/>
  ${parts.join("\n")}
</svg>`;

  const [textLayer, qrPng, logo] = await Promise.all([
    sharp(Buffer.from(svg)).png().toBuffer(),
    renderFoodCouponQrPng(input.token),
    readFile(EVENT_PASS_LOGO_PATH).then((file) =>
      sharp(file)
        .resize(340, 120, { fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer()
    ),
  ]);
  const logoMeta = await sharp(logo).metadata();
  const logoLeft = Math.round((COUPON_IMAGE_WIDTH - (logoMeta.width ?? 340)) / 2);

  return sharp(textLayer)
    .composite([
      { input: logo, left: logoLeft, top: 72 },
      { input: qrPng, left: COUPON_QR_X, top: COUPON_QR_Y },
    ])
    .png()
    .toBuffer();
}
