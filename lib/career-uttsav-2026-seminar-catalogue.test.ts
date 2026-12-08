import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CAREER_UTTSAV_SEMINARS } from "@/features/dashboard/seminars";
import {
  APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS,
  WHATSAPP_SEMINAR_ARTWORK_PATH,
} from "@/lib/server/whatsapp/whatsapp-artwork-seminar-catalog";
import {
  CAREER_UTTSAV_2026_SEMINAR_CATALOGUE,
  CAREER_UTTSAV_2026_PREFERENCE_TITLES,
  HISTORICAL_FUNDING_SEMINAR_TITLE,
} from "@/lib/career-uttsav-2026-seminar-catalogue";
import { PRODUCTION_EVT001_PANELIST_SLOTS } from "@/lib/server/seminar-preference-reconciliation/production-seminar-catalogue-fixture";
import { CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS } from "@/lib/server/career-uttsav-2026-artwork-event-seminars";

describe("Career Uttsav 2026 seminar catalogue contract", () => {
  it("lists exactly 14 active seminars with stable ids", () => {
    expect(CAREER_UTTSAV_2026_SEMINAR_CATALOGUE).toHaveLength(14);
    expect(CAREER_UTTSAV_2026_PREFERENCE_TITLES).toEqual([...CAREER_UTTSAV_SEMINARS]);
    expect(CAREER_UTTSAV_SEMINARS).not.toContain(HISTORICAL_FUNDING_SEMINAR_TITLE);
    expect(CAREER_UTTSAV_2026_SEMINAR_CATALOGUE.map((row) => row.id)).toEqual(
      CAREER_UTTSAV_2026_SEMINAR_CATALOGUE.map(
        (_, index) => `sem-2026-${String(index + 1).padStart(2, "0")}`
      )
    );
  });

  it("matches WhatsApp v2 artwork slot labels", () => {
    expect([...APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS]).toEqual([
      ...CAREER_UTTSAV_2026_PREFERENCE_TITLES,
    ]);
    expect(CAREER_UTTSAV_2026_SEMINAR_CATALOGUE[10]?.preferenceTitle).toContain(
      "Defence Services"
    );
  });

  it("aligns evt-001 fixture schedule with approved capacities", () => {
    for (const row of CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS) {
      expect(row.panelistSlots).toBe(PRODUCTION_EVT001_PANELIST_SLOTS[row.id]);
    }
  });

  it("ships the approved WhatsApp artwork bytes unchanged", async () => {
    const absolutePath = join(process.cwd(), WHATSAPP_SEMINAR_ARTWORK_PATH);
    const buffer = readFileSync(absolutePath);
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    expect(buffer.length).toBe(947_275);
    const sharp = await import("sharp");
    const meta = await sharp.default(buffer).metadata();
    expect(meta.width).toBe(1426);
    expect(meta.height).toBe(1103);
    expect(sha256).toBe(
      "de6762354639d24426a4a174ddfd7dd96a15e837e9e409b451fa4fac9078ae6c"
    );
  });
});