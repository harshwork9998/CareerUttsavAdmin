import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  isLegacyCareerUttsavSeminarTitle,
  seminarTitlesMatch,
} from "@/features/dashboard/seminars";
import { CAREER_UTTSAV_2026_PREFERENCE_TITLES } from "@/lib/career-uttsav-2026-seminar-catalogue";
import { CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS } from "@/lib/server/career-uttsav-2026-artwork-event-seminars";
import type { SeminarOption, WhatsAppBotAction } from "@/lib/server/whatsapp/registration-conversation";

export const WHATSAPP_SEMINAR_ARTWORK_FILENAME =
  "career-uttsav-2026-seminars-v2.png";

export const WHATSAPP_SEMINAR_ARTWORK_PATH = `public/whatsapp/${WHATSAPP_SEMINAR_ARTWORK_FILENAME}`;

/** Increment when the WhatsApp seminar image or slot catalogue changes. */
export const WHATSAPP_ARTWORK_CATALOGUE_VERSION = 2;

/**
 * Session titles as printed on the approved WhatsApp artwork (Dec 2026).
 * Slot numbers 1–14 map to sem-2026-01 … sem-2026-14 by canonical ID.
 */
export const APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS =
  CAREER_UTTSAV_2026_PREFERENCE_TITLES;

export const WHATSAPP_ARTWORK_SLOT_11_NUMBER = 11;

export const WHATSAPP_ARTWORK_CATALOGUE_UPDATED_MESSAGE = `We’ve refreshed the seminar list for Career Uttsav 2026.

Please use the updated session numbers in the image below before you reply.`;

export const WHATSAPP_ARTWORK_SLOT_11_DEFENCE_NOTICE = `Note: Session 11 is now “Serving the Nation in Uniform: Careers in Defence Services” (it is no longer a funding session).`;

export const WHATSAPP_ARTWORK_ACKNOWLEDGEMENT_PROMPT = `When you have the updated session list, reply OK (or type OK).

Then send up to 3 session numbers from that image.`;

export const WHATSAPP_ARTWORK_ACKNOWLEDGED_READY_PROMPT = `Great — reply with up to 3 session numbers from the image, separated by commas.
Example: 2,8,14`;

export const WHATSAPP_SEMINAR_IMAGE_CAPTION = `🎤 Now build your Career Uttsav shortlist.

Pick up to 3 sessions you’d genuinely like to attend.

Don’t worry - you’re not locking yourself in. This just helps us understand what interests you.

Reply with up to 3 session numbers, separated by commas.
Example: 2 or 2,8 or 2,8,14`;

export const WHATSAPP_SEMINAR_TOO_MANY_SESSIONS_MESSAGE = `You can select a maximum of 3 sessions.

Please reply with up to 3 session numbers, separated by commas.
Example: 2,8,14`;

export const WHATSAPP_SEMINAR_MALFORMED_INPUT_MESSAGE = `Please reply using the session numbers shown in the image, separated by commas.

Example: 2,8,14`;

export const WHATSAPP_SEMINAR_OUT_OF_RANGE_MESSAGE = `Please choose session numbers from 1 to 14.

Example: 2,8,14`;

export const WHATSAPP_SEMINAR_DUPLICATE_NUMBER_MESSAGE = `You’ve selected the same session more than once.

Please choose different session numbers.
Example: 2,8`;

export const WHATSAPP_SEMINAR_FINISH_SAVED_ONE = `Good pick! 👌
I’ve saved it for you.

Tap Finish Registration to continue.`;

export const WHATSAPP_SEMINAR_FINISH_SAVED_TWO = `Nice picks! 👌
I’ve saved them for you.

Tap Finish Registration to continue.`;

export const WHATSAPP_SEMINAR_FINISH_SAVED_THREE = `That’s your three! 🎯
I’ve saved them for you.

Tap Finish Registration to continue.`;

export const WHATSAPP_SEMINAR_FINISH_REMINDER_PROMPT = `I’ve saved your seminar choices.

Tap Finish Registration to continue.`;

export const WHATSAPP_SEMINAR_FINISH_BUTTON_TITLE = "Finish Registration";

export type ArtworkSeminarDefinition = {
  number: number;
  title: string;
  day: 1 | 2;
};

export const WHATSAPP_ARTWORK_SEMINAR_DEFINITIONS: readonly ArtworkSeminarDefinition[] =
  APPROVED_WHATSAPP_ARTWORK_SEMINAR_LABELS.map((title, index) => ({
    number: index + 1,
    title,
    day: (index < 7 ? 1 : 2) as 1 | 2,
  }));

export type ArtworkSeminarSelectionParseError =
  | "TOO_MANY_SELECTIONS"
  | "DUPLICATE_SELECTION"
  | "OUT_OF_RANGE"
  | "MALFORMED";

export type ParsedArtworkSeminarSelection =
  | { ok: true; seminarIds: string[]; numbers: number[] }
  | { ok: false; error: ArtworkSeminarSelectionParseError };

export type ArtworkSeminarResolution = {
  numberToId: Map<number, string>;
  idToNumber: Map<string, number>;
  idToTitle: Map<string, string>;
};

export class ArtworkSeminarMappingError extends Error {
  readonly unmatched: Array<{ number: number; title: string }>;

  constructor(unmatched: Array<{ number: number; title: string }>) {
    super(
      `Unable to map artwork seminars to registration records: ${unmatched
        .map((entry) => `#${entry.number} ${entry.title}`)
        .join("; ")}`
    );
    this.unmatched = unmatched;
  }
}

export function eventArtworkSeminarsToSeminarOptions(
  eventSeminars: Array<{
    id: string;
    title: string;
    date?: string | null;
    startTime?: string | null;
  }>
): SeminarOption[] {
  return eventSeminars
    .filter((seminar) => seminar.id && seminar.title?.trim())
    .map((seminar) => ({
      id: seminar.id,
      title: seminar.title.trim(),
      date: seminar.date ?? undefined,
      startTime: seminar.startTime ?? undefined,
    }));
}

function canonicalArtworkEventSeminarId(artworkNumber: number): string {
  const row = CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS[artworkNumber - 1];
  return row?.id ?? `sem-2026-${String(artworkNumber).padStart(2, "0")}`;
}

function resolveArtworkSeminarMatch(
  definition: ArtworkSeminarDefinition,
  eventArtworkSeminarOptions: SeminarOption[],
  claimedIds: Set<string>
): SeminarOption | null {
  const canonicalId = canonicalArtworkEventSeminarId(definition.number);
  const byCanonicalId = eventArtworkSeminarOptions.find(
    (option) => option.id === canonicalId && !claimedIds.has(option.id)
  );
  if (byCanonicalId) {
    return byCanonicalId;
  }

  const titleMatches = eventArtworkSeminarOptions.filter(
    (option) =>
      !claimedIds.has(option.id) &&
      !isLegacyCareerUttsavSeminarTitle(option.title) &&
      seminarTitlesMatch(option.title, definition.title)
  );
  if (titleMatches.length === 1) {
    return titleMatches[0]!;
  }
  if (titleMatches.length > 1) {
    throw new ArtworkSeminarMappingError([
      {
        number: definition.number,
        title: `${definition.title} (duplicate event records)`,
      },
    ]);
  }

  const exactMatches = eventArtworkSeminarOptions.filter(
    (option) =>
      !claimedIds.has(option.id) &&
      option.title.trim() === definition.title
  );
  if (exactMatches.length === 1) {
    return exactMatches[0]!;
  }
  if (exactMatches.length > 1) {
    throw new ArtworkSeminarMappingError([
      {
        number: definition.number,
        title: `${definition.title} (duplicate event records)`,
      },
    ]);
  }

  return null;
}

/**
 * Maps artwork numbers to real current-event seminar IDs only.
 * Prefer canonical sem-2026-NN rows, then normalized title match.
 * Does not fall back to the legacy 20-title catalogue or cat-* only rows.
 */
export function resolveArtworkSeminarSelection(
  eventArtworkSeminarOptions: SeminarOption[]
): ArtworkSeminarResolution {
  const numberToId = new Map<number, string>();
  const idToNumber = new Map<string, number>();
  const idToTitle = new Map<string, string>();
  const unmatched: Array<{ number: number; title: string }> = [];
  const claimedIds = new Set<string>();

  for (const definition of WHATSAPP_ARTWORK_SEMINAR_DEFINITIONS) {
    const match = resolveArtworkSeminarMatch(
      definition,
      eventArtworkSeminarOptions,
      claimedIds
    );

    if (!match) {
      unmatched.push({ number: definition.number, title: definition.title });
      continue;
    }

    const priorNumber = idToNumber.get(match.id);
    if (priorNumber !== undefined) {
      throw new ArtworkSeminarMappingError([
        {
          number: definition.number,
          title: `${definition.title} (shares event ID with #${priorNumber})`,
        },
      ]);
    }

    claimedIds.add(match.id);
    numberToId.set(definition.number, match.id);
    idToNumber.set(match.id, definition.number);
    idToTitle.set(match.id, definition.title);
  }

  if (unmatched.length > 0) {
    throw new ArtworkSeminarMappingError(unmatched);
  }

  return { numberToId, idToNumber, idToTitle };
}

function tokenizeSelectionInput(input: string): string[] {
  return input
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean);
}

function isNumericToken(token: string): boolean {
  return /^[1-9][0-9]*$/.test(token);
}

export function isArtworkSeminarNumericSelectionInput(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) {
    return false;
  }
  const tokens = tokenizeSelectionInput(trimmed);
  if (tokens.length === 0 || tokens.length > 3) {
    return false;
  }
  return tokens.every(isNumericToken);
}

export function artworkCatalogueRefreshActions(input: string): WhatsAppBotAction[] {
  const tokens = tokenizeSelectionInput(input.trim());
  const includesSlot11 = tokens.some(
    (token) => Number.parseInt(token, 10) === WHATSAPP_ARTWORK_SLOT_11_NUMBER
  );
  const actions: WhatsAppBotAction[] = [
    { type: "TEXT", body: WHATSAPP_ARTWORK_CATALOGUE_UPDATED_MESSAGE },
  ];
  if (includesSlot11) {
    actions.push({ type: "TEXT", body: WHATSAPP_ARTWORK_SLOT_11_DEFENCE_NOTICE });
  }
  actions.push(...whatsAppSeminarPickerActions());
  return actions;
}

export function hasCurrentWhatsAppArtworkCatalogue(
  seminarArtworkCatalogueVersion: number | null | undefined
): boolean {
  return seminarArtworkCatalogueVersion === WHATSAPP_ARTWORK_CATALOGUE_VERSION;
}

export function isArtworkCatalogueAcknowledgementInput(input: string): boolean {
  const normalized = input.trim().toLowerCase();
  return (
    normalized === "ok" ||
    normalized === "okay" ||
    normalized === "yes" ||
    normalized === "got it" ||
    normalized === "done"
  );
}

export function canApplyArtworkNumericSelection(input: {
  seminarArtworkCatalogueVersion?: number | null;
  seminarArtworkCatalogueAcknowledged?: boolean | null;
}): boolean {
  return (
    hasCurrentWhatsAppArtworkCatalogue(input.seminarArtworkCatalogueVersion) &&
    input.seminarArtworkCatalogueAcknowledged === true
  );
}

export function markWhatsAppArtworkCatalogueShown<
  T extends { seminarArtworkCatalogueVersion?: number | null },
>(conversation: T): T {
  return {
    ...conversation,
    seminarArtworkCatalogueVersion: WHATSAPP_ARTWORK_CATALOGUE_VERSION,
  };
}

export function markWhatsAppArtworkCatalogueAcknowledged<
  T extends { seminarArtworkCatalogueAcknowledged?: boolean | null },
>(conversation: T): T {
  return {
    ...conversation,
    seminarArtworkCatalogueAcknowledged: true,
  };
}

export function parseArtworkSeminarSelectionInput(
  input: string,
  resolution: ArtworkSeminarResolution
): ParsedArtworkSeminarSelection {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: "MALFORMED" };
  }

  const tokens = tokenizeSelectionInput(trimmed);
  if (tokens.length === 0) {
    return { ok: false, error: "MALFORMED" };
  }
  if (tokens.length > 3) {
    return { ok: false, error: "TOO_MANY_SELECTIONS" };
  }

  const resolvedIds: string[] = [];
  const resolvedNumbers: number[] = [];
  const seenNumbers = new Set<number>();

  for (const token of tokens) {
    if (!isNumericToken(token)) {
      return { ok: false, error: "MALFORMED" };
    }

    const position = Number.parseInt(token, 10);
    if (position < 1 || position > 14) {
      return { ok: false, error: "OUT_OF_RANGE" };
    }

    const seminarId = resolution.numberToId.get(position);
    if (!seminarId) {
      return { ok: false, error: "OUT_OF_RANGE" };
    }

    if (seenNumbers.has(position)) {
      return { ok: false, error: "DUPLICATE_SELECTION" };
    }

    seenNumbers.add(position);
    resolvedNumbers.push(position);
    resolvedIds.push(seminarId);
  }

  if (resolvedIds.length === 0) {
    return { ok: false, error: "MALFORMED" };
  }

  return { ok: true, seminarIds: resolvedIds, numbers: resolvedNumbers };
}

export function artworkSeminarSelectionErrorActions(
  error: ArtworkSeminarSelectionParseError
): Array<{ type: "TEXT"; body: string }> {
  switch (error) {
    case "TOO_MANY_SELECTIONS":
      return [{ type: "TEXT", body: WHATSAPP_SEMINAR_TOO_MANY_SESSIONS_MESSAGE }];
    case "DUPLICATE_SELECTION":
      return [{ type: "TEXT", body: WHATSAPP_SEMINAR_DUPLICATE_NUMBER_MESSAGE }];
    case "OUT_OF_RANGE":
      return [{ type: "TEXT", body: WHATSAPP_SEMINAR_OUT_OF_RANGE_MESSAGE }];
    case "MALFORMED":
      return [{ type: "TEXT", body: WHATSAPP_SEMINAR_MALFORMED_INPUT_MESSAGE }];
  }
}

export function seminarFinishAcknowledgementBody(
  selectionCount: number
): string {
  if (selectionCount === 1) {
    return WHATSAPP_SEMINAR_FINISH_SAVED_ONE;
  }
  if (selectionCount === 2) {
    return WHATSAPP_SEMINAR_FINISH_SAVED_TWO;
  }
  return WHATSAPP_SEMINAR_FINISH_SAVED_THREE;
}

export function selectedArtworkSeminarIdsStillValid(
  selectedSeminarIds: string[],
  resolution: ArtworkSeminarResolution
): boolean {
  if (selectedSeminarIds.length === 0) {
    return false;
  }

  const allowedIds = new Set(resolution.idToNumber.keys());
  return selectedSeminarIds.every((seminarId) => allowedIds.has(seminarId));
}

export function buildSeminarArtworkSummaryBody(
  selectedSeminarIds: string[],
  resolution: ArtworkSeminarResolution
): string {
  const day1Titles: string[] = [];
  const day2Titles: string[] = [];

  for (const seminarId of selectedSeminarIds) {
    const number = resolution.idToNumber.get(seminarId);
    const title = resolution.idToTitle.get(seminarId);
    if (!number || !title) {
      continue;
    }
    if (number >= 1 && number <= 7) {
      day1Titles.push(title);
    } else if (number >= 8 && number <= 14) {
      day2Titles.push(title);
    }
  }

  const lines = ["✅ Seminar preferences selected", ""];

  if (day1Titles.length > 0) {
    lines.push("Day 1");
    for (const title of day1Titles) {
      lines.push(`• ${title}`);
    }
    lines.push("");
  }

  if (day2Titles.length > 0) {
    lines.push("Day 2");
    for (const title of day2Titles) {
      lines.push(`• ${title}`);
    }
    lines.push("");
  }

  lines.push("Your seminar preferences are saved. Completing your registration...");
  return lines.join("\n");
}

let cachedSeminarArtworkBase64: string | null = null;

export function readWhatsAppSeminarArtworkBase64(): string {
  if (cachedSeminarArtworkBase64) {
    return cachedSeminarArtworkBase64;
  }

  const absolutePath = join(process.cwd(), WHATSAPP_SEMINAR_ARTWORK_PATH);
  const buffer = readFileSync(absolutePath);
  cachedSeminarArtworkBase64 = buffer.toString("base64");
  return cachedSeminarArtworkBase64;
}

export function buildWhatsAppSeminarPickerMediaAction(): WhatsAppBotAction {
  return {
    type: "MEDIA",
    mimeType: "image/png",
    filename: WHATSAPP_SEMINAR_ARTWORK_FILENAME,
    contentBase64: readWhatsAppSeminarArtworkBase64(),
    caption: WHATSAPP_SEMINAR_IMAGE_CAPTION,
  };
}

export function whatsAppSeminarPickerActions(): WhatsAppBotAction[] {
  return [buildWhatsAppSeminarPickerMediaAction()];
}
