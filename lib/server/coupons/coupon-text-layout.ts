import type { Font } from "opentype.js";

import type { CouponTextRegion } from "@/lib/server/coupons/coupon-artwork-layout";

export function drawable(face: Font, value: string): string {
  let result = "";
  for (const char of value) {
    const glyph = face.charToGlyph(char);
    result += glyph.unicode === undefined ? "" : char;
  }
  return result.trim();
}

function widthOf(face: Font, text: string, fontSize: number): number {
  return face.getAdvanceWidth(drawable(face, text), fontSize);
}

function wrapWords(
  face: Font,
  text: string,
  maxWidth: number,
  fontSize: number,
  maxLines: number
): string[] | null {
  const words = drawable(face, text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (widthOf(face, next, fontSize) > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) return null;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) return null;
  if (lines.some((line) => widthOf(face, line, fontSize) > maxWidth)) return null;
  return lines;
}

function ellipsize(face: Font, text: string, maxWidth: number, fontSize: number): string {
  const base = drawable(face, text);
  if (widthOf(face, base, fontSize) <= maxWidth) return base;
  let result = base;
  while (result.length > 1 && widthOf(face, `${result}…`, fontSize) > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

export type FittedTextBlock = {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  baselineStart: number;
};

function verticalMetrics(
  lines: string[],
  fontSize: number,
  lineHeight: number,
  baselineStart: number
): { top: number; bottom: number } {
  const top = baselineStart - fontSize * 0.72;
  const lastBaseline = baselineStart + (lines.length - 1) * lineHeight;
  const bottom = lastBaseline + fontSize * 0.26;
  return { top, bottom };
}

function fitsRegion(
  lines: string[],
  fontSize: number,
  lineHeight: number,
  baselineStart: number,
  regionTop: number,
  regionBottom: number
): boolean {
  const { top, bottom } = verticalMetrics(lines, fontSize, lineHeight, baselineStart);
  return top >= regionTop && bottom <= regionBottom;
}

export function fitTextBlock(face: Font, text: string, block: CouponTextRegion): FittedTextBlock {
  const regionTop = block.regionTop;
  const regionBottom = block.regionBottom;
  const lineGapPx = block.lineGapPx;
  for (let fontSize = block.fontSize; fontSize >= block.minFontSize; fontSize -= 1) {
    const wrapped = wrapWords(face, text, block.maxWidth, fontSize, block.maxLines);
    if (wrapped) {
      const lineHeight = fontSize + lineGapPx;
      const totalHeight = wrapped.length * lineHeight;
      const baselineStart =
        regionBottom - (regionBottom - regionTop - totalHeight) / 2 - fontSize * 0.1;
      if (fitsRegion(wrapped, fontSize, lineHeight, baselineStart, regionTop, regionBottom)) {
        return { lines: wrapped, fontSize, lineHeight, baselineStart };
      }
    }
  }
  const fontSize = block.minFontSize;
  const lineHeight = fontSize + lineGapPx;
  const single = ellipsize(face, text, block.maxWidth, fontSize);
  let baselineStart = regionBottom - fontSize * 0.1;
  const singleLines = [single];
  if (!fitsRegion(singleLines, fontSize, lineHeight, baselineStart, regionTop, regionBottom)) {
    baselineStart = regionTop + fontSize * 0.72;
  }
  return { lines: singleLines, fontSize, lineHeight, baselineStart };
}