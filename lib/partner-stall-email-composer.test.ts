import { describe, expect, it } from "vitest";

import { buildStallAllocationEmailDraft } from "@/lib/server/partner-stall-allocation-email-template";
import {
  STALL_EMAIL_CANONICAL_PDF_URL,
  createInitialStallComposerState,
  emailHtmlHasLeakingPreviewAssets,
  emailHtmlHasStallLayout,
  validateStallEmailSubmitHtml,
} from "@/lib/partner-stall-email-composer";

const sampleStall = {
  identifier: "SP 15",
  identifierKey: "sp-15",
  resolvedStallSizeOption: "6 (3x2)",
  fabrication: {
    stallSizeOption: "6 (3x2)" as const,
    dimensionsLabel: "3 × 2 m",
    areaLabel: "6 m²",
    backWall: {
      label: "Back wall" as const,
      widthFt: "10",
      heightFt: "8" as const,
      quantity: 1,
    },
    sideWall: {
      label: "Side wall" as const,
      widthFt: "6.5",
      heightFt: "8" as const,
      quantity: 1,
    },
  },
};

describe("partner stall email composer guards", () => {
  it("treats branded allocation HTML as complete", () => {
    const { html } = buildStallAllocationEmailDraft({
      institutionName: "Demo",
      fasciaName: "Demo Fascia",
      stalls: [sampleStall],
      includeLogo: false,
    });
    expect(emailHtmlHasStallLayout(html)).toBe(true);
    expect(validateStallEmailSubmitHtml(html)).toEqual({ ok: true });
    expect(html).toContain(STALL_EMAIL_CANONICAL_PDF_URL);
  });

  it("rejects empty and table-less HTML so Send stays disabled client-side", () => {
    expect(validateStallEmailSubmitHtml("")).toMatchObject({ ok: false });
    expect(validateStallEmailSubmitHtml("<html><body><p>Hi</p></body></html>")).toMatchObject({
      ok: false,
    });
  });

  it("rejects blob and data preview URLs before POST", () => {
    const leaking =
      '<html><body><table></table><img src="blob:preview" />career-uttsav-bengaluru-2026-stall-layout.pdf</body></html>';
    expect(emailHtmlHasLeakingPreviewAssets(leaking)).toBe(true);
    expect(validateStallEmailSubmitHtml(leaking)).toMatchObject({ ok: false });
  });

  it("initial composer state is not editor-ready", () => {
    const state = createInitialStallComposerState();
    expect(state.editorReady).toBe(false);
    expect(state.draftHtml).toBe("");
    expect(state.loading).toBe(false);
  });
});

/**
 * Browser iframe `onLoad`, `contentEditable`, and `srcDoc` timing are not reproduced
 * faithfully in vitest (no @testing-library/react in this repo). Use the manual browser
 * checklist in the hotfix completion report for those acceptance steps.
 */