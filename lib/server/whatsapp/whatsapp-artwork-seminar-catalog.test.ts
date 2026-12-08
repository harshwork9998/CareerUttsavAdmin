import { describe, expect, it } from "vitest";

import { CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS } from "@/lib/server/career-uttsav-2026-artwork-event-seminars";
import {
  REGISTRATION_INTERACTIVE_IDS,
} from "@/lib/server/whatsapp/registration-interactive-ids";
import {
  META_BUTTON_TITLE_LIMIT,
  validateWhatsAppButtonAction,
} from "@/lib/server/whatsapp/meta-action-mapper";
import {
  APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS,
  ArtworkSeminarMappingError,
  WHATSAPP_ARTWORK_SLOT_11_NUMBER,
  WHATSAPP_ARTWORK_SEMINAR_DEFINITIONS,
  WHATSAPP_SEMINAR_ARTWORK_FILENAME,
  WHATSAPP_SEMINAR_ARTWORK_PATH,
  artworkCatalogueRefreshActions,
  isArtworkSeminarNumericSelectionInput,
  WHATSAPP_ARTWORK_SLOT_11_DEFENCE_NOTICE,
  WHATSAPP_SEMINAR_IMAGE_CAPTION,
  buildSeminarArtworkSummaryBody,
  buildWhatsAppSeminarPickerMediaAction,
  parseArtworkSeminarSelectionInput,
  resolveArtworkSeminarSelection,
} from "@/lib/server/whatsapp/whatsapp-artwork-seminar-catalog";
import { buildWhatsAppRegistrationReminder2hActions } from "@/lib/server/whatsapp/whatsapp-registration-reminder-messages";
import { createInitialConversationState } from "@/lib/server/whatsapp/registration-conversation";
import {
  buildTestEventArtworkSeminarOptions,
} from "@/lib/server/whatsapp/whatsapp-seminar-test-fixtures";

describe("whatsapp artwork seminar catalog", () => {
  const eventOptions = buildTestEventArtworkSeminarOptions();
  const resolution = resolveArtworkSeminarSelection(eventOptions);

  it("defines exactly 14 artwork seminars with approved artwork labels", () => {
    expect(WHATSAPP_ARTWORK_SEMINAR_DEFINITIONS).toHaveLength(14);
    expect(
      WHATSAPP_ARTWORK_SEMINAR_DEFINITIONS.map((definition) => definition.title)
    ).toEqual([...APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS]);
    expect(
      WHATSAPP_ARTWORK_SEMINAR_DEFINITIONS.map((definition) => definition.number)
    ).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  });

  it("maps all 14 artwork numbers to distinct event seminar IDs", () => {
    const ids = WHATSAPP_ARTWORK_SEMINAR_DEFINITIONS.map(
      (definition) => resolution.numberToId.get(definition.number)
    );
    expect(ids).toHaveLength(14);
    expect(new Set(ids).size).toBe(14);
    for (const id of ids) {
      expect(id).toMatch(/^sem-2026-/);
    }
  });

  it("maps artwork numbers by canonical sem-2026-NN ids when only #1 title matches exactly", () => {
    const productionLikeOptions = CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS.map(
      (seminar, index) => ({
        id: seminar.id,
        title:
          index === 0
            ? seminar.title
            : `Stored legacy title row ${index + 1}`,
      })
    );
    const productionLikeResolution =
      resolveArtworkSeminarSelection(productionLikeOptions);
    for (const definition of WHATSAPP_ARTWORK_SEMINAR_DEFINITIONS) {
      expect(productionLikeResolution.numberToId.get(definition.number)).toBe(
        `sem-2026-${String(definition.number).padStart(2, "0")}`
      );
    }
    expect(
      parseArtworkSeminarSelectionInput("1,5,6", productionLikeResolution)
    ).toEqual({
      ok: true,
      seminarIds: ["sem-2026-01", "sem-2026-05", "sem-2026-06"],
      numbers: [1, 5, 6],
    });
    expect(parseArtworkSeminarSelectionInput("2", productionLikeResolution)).toEqual({
      ok: true,
      seminarIds: ["sem-2026-02"],
      numbers: [2],
    });
    expect(
      parseArtworkSeminarSelectionInput("2,8,14", productionLikeResolution)
    ).toEqual({
      ok: true,
      seminarIds: ["sem-2026-02", "sem-2026-08", "sem-2026-14"],
      numbers: [2, 8, 14],
    });
  });

  it("maps #1 and #11 to dedicated event records", () => {
    expect(resolution.numberToId.get(1)).toBe("sem-2026-01");
    expect(resolution.numberToId.get(WHATSAPP_ARTWORK_SLOT_11_NUMBER)).toBe(
      "sem-2026-11"
    );
    expect(resolution.idToTitle.get("sem-2026-11")).toBe(
      APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS[10]
    );
  });

  it("maps #3 unambiguously to sem-2026-03 using artwork label", () => {
    expect(resolution.numberToId.get(3)).toBe("sem-2026-03");
    expect(resolution.idToTitle.get("sem-2026-03")).toBe(
      APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS[2]
    );
  });

  it("does not share IDs between #2 and #12 or #4 and #10", () => {
    expect(resolution.numberToId.get(2)).toBe("sem-2026-02");
    expect(resolution.numberToId.get(12)).toBe("sem-2026-12");
    expect(resolution.numberToId.get(4)).toBe("sem-2026-04");
    expect(resolution.numberToId.get(10)).toBe("sem-2026-10");
    expect(resolution.numberToId.get(2)).not.toBe(resolution.numberToId.get(12));
    expect(resolution.numberToId.get(4)).not.toBe(resolution.numberToId.get(10));
  });

  it("does not resolve artwork numbers from catalogue-only cat-* options", () => {
    const catalogueOnly = [
      {
        id: "cat-how-to-score-well-in-board-exams",
        title: "How to score well in Board Exams?",
      },
    ];
    expect(() => resolveArtworkSeminarSelection(catalogueOnly)).toThrow(
      ArtworkSeminarMappingError
    );
  });

  it("uses artwork titles in WhatsApp finish summary", () => {
    const body = buildSeminarArtworkSummaryBody(
      ["sem-2026-02", "sem-2026-08", "sem-2026-14"],
      resolution
    );
    expect(body).toContain(`Day 1\n• ${APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS[1]}`);
    expect(body).toContain(`Day 2\n• ${APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS[7]}`);
    expect(body).toContain(`• ${APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS[13]}`);
    expect(body).not.toContain("New-age Engineering Careers");
    expect(body).not.toContain("How to score well in Board Exams?");
  });

  it("omits an empty day heading", () => {
    const body = buildSeminarArtworkSummaryBody(["sem-2026-02"], resolution);
    expect(body).toContain("Day 1");
    expect(body).toContain(APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS[1]);
    expect(body).not.toContain("Day 2");
  });

  it("accepts valid numeric selections and persists event IDs", () => {
    expect(parseArtworkSeminarSelectionInput("2", resolution)).toEqual({
      ok: true,
      seminarIds: ["sem-2026-02"],
      numbers: [2],
    });
    expect(parseArtworkSeminarSelectionInput("2,8,14", resolution)).toEqual({
      ok: true,
      seminarIds: ["sem-2026-02", "sem-2026-08", "sem-2026-14"],
      numbers: [2, 8, 14],
    });
    expect(parseArtworkSeminarSelectionInput("2, 8, 14", resolution)).toEqual({
      ok: true,
      seminarIds: ["sem-2026-02", "sem-2026-08", "sem-2026-14"],
      numbers: [2, 8, 14],
    });
    expect(parseArtworkSeminarSelectionInput("1,2,3,4", resolution)).toEqual({
      ok: false,
      error: "TOO_MANY_SELECTIONS",
    });
  });

  it("builds seminar picker media from approved asset path", () => {
    const action = buildWhatsAppSeminarPickerMediaAction();
    expect(action.type).toBe("MEDIA");
    if (action.type !== "MEDIA") return;
    expect(action.filename).toBe(WHATSAPP_SEMINAR_ARTWORK_FILENAME);
    expect(action.caption).toBe(WHATSAPP_SEMINAR_IMAGE_CAPTION);
    expect(WHATSAPP_SEMINAR_ARTWORK_PATH).toBe(
      `public/whatsapp/${WHATSAPP_SEMINAR_ARTWORK_FILENAME}`
    );
    expect(action.contentBase64.length).toBeGreaterThan(100);
  });

  it("aligns artwork slot numbers with canonical sem-2026-NN event IDs", () => {
    expect(CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS).toHaveLength(14);
    for (const definition of WHATSAPP_ARTWORK_SEMINAR_DEFINITIONS) {
      expect(resolution.numberToId.get(definition.number)).toBe(
        `sem-2026-${String(definition.number).padStart(2, "0")}`
      );
    }
  });

  it("flags catalogue refresh when slot 11 appears in stale numeric input", () => {
    expect(isArtworkSeminarNumericSelectionInput("11")).toBe(true);
    const actions = artworkCatalogueRefreshActions("2,11");
    expect(
      actions.some(
        (action) =>
          action.type === "TEXT" &&
          action.body === WHATSAPP_ARTWORK_SLOT_11_DEFENCE_NOTICE
      )
    ).toBe(true);
    expect(actions.some((action) => action.type === "MEDIA")).toBe(true);
  });

  it("uses Continue as the visible 2h reminder button within Meta limits", () => {
    const actions = buildWhatsAppRegistrationReminder2hActions({
      ...createInitialConversationState("919876543210"),
      studentName: "Aarav Sharma",
    });
    const buttons = actions[0]?.type === "BUTTONS" ? actions[0].buttons : [];
    expect(buttons[0]).toEqual({
      id: REGISTRATION_INTERACTIVE_IDS.CONTINUE,
      title: "Continue",
    });
    expect(buttons[0]?.title.length).toBeLessThanOrEqual(META_BUTTON_TITLE_LIMIT);
    if (actions[0]?.type === "BUTTONS") {
      expect(validateWhatsAppButtonAction(actions[0]).ok).toBe(true);
    }
  });
});
