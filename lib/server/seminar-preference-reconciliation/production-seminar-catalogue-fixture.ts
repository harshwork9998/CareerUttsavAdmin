import {
  DEFENCE_SEMINAR_ID,
  EXPECTED_DEFENCE_MASTER_TITLE,
  EXPECTED_SEMINAR_IDS,
} from "./aliases";

/**
 * Verified evt-001 production seminar master snapshot for reconciliation
 * preconditions and disposable PG fixtures.
 *
 * Fixture titles exclude known trailing spaces stored on some production
 * seminar rows; validation compares via normalizeTitleKey (trim + collapse).
 *
 * Defence is sem-2026-11. Historical Funding preferences stay unlinked with
 * FUNDING_SEMINAR_TITLE.
 */
export const PRODUCTION_EVT001_SEMINAR_TITLES: Record<string, string> = {
  "sem-2026-01": "DO WHAT YOU LOVE - Passion, Purpose and Profession",
  "sem-2026-02": "ENGINEERING NEXT - New-Age Branches and Careers",
  "sem-2026-03": "DESIGN AND ARCHITECTURE - Creativity Meets Technology",
  "sem-2026-04": "MANAGEMENT REIMAGINED - Building Future Leaders",
  "sem-2026-05": "LIBERAL ARTS - Careers, Myths and Facts",
  "sem-2026-06": "COMMERCE AND FINANCE - Future Careers and FinTech",
  "sem-2026-07": "STUDY ABROAD - Global Pathways and Opportunities",
  "sem-2026-08": "MEDICINE AND HEALTH SCIENCES - Career Choices -Myths and Facts",
  "sem-2026-09": "BUILDING A CAREER IN LAW - Emerging Opportunities",
  "sem-2026-10": "ENTERPRENEURSHIP AND LEADERSHIP - Startups and Innovation",
  [DEFENCE_SEMINAR_ID]: EXPECTED_DEFENCE_MASTER_TITLE,
  "sem-2026-12": "ENGINEERING IN THE AGE OF AI - Future Technologies and Careers",
  "sem-2026-13": "BEYOND THE USUAL - Exploring Offbeat Careers",
  "sem-2026-14":
    "THE ART AND SCIENCE OF ACING BOARD EXAMS - Planning Practice Performance",
};

/** Production rows known to carry a single trailing space on the master title. */
export const PRODUCTION_EVT001_TITLES_WITH_TRAILING_SPACE = new Set<string>([
  "sem-2026-04",
  "sem-2026-05",
  "sem-2026-06",
  "sem-2026-07",
  "sem-2026-08",
  "sem-2026-10",
  "sem-2026-11",
  "sem-2026-12",
  "sem-2026-13",
]);

/** Exact stored title on the five approved unlinked Defence → Funding corrections. */
export const PRODUCTION_UNLINKED_DEFENCE_PREFERENCE_TITLE = EXPECTED_DEFENCE_MASTER_TITLE;

/** Verified production panelist capacities for sem-2026-01 … sem-2026-14 (0 = configured, none). */
export const PRODUCTION_EVT001_PANELIST_SLOTS: Record<string, number> = {
  "sem-2026-01": 0,
  "sem-2026-02": 4,
  "sem-2026-03": 3,
  "sem-2026-04": 4,
  "sem-2026-05": 3,
  "sem-2026-06": 4,
  "sem-2026-07": 3,
  "sem-2026-08": 4,
  "sem-2026-09": 3,
  "sem-2026-10": 4,
  [DEFENCE_SEMINAR_ID]: 0,
  "sem-2026-12": 4,
  "sem-2026-13": 3,
  "sem-2026-14": 0,
};

export type ProductionSeminarMasterRow = {
  id: string;
  title: string;
  panelistSlots: number | null;
};

export function productionEvt001SeminarMastersForTests(): ProductionSeminarMasterRow[] {
  return EXPECTED_SEMINAR_IDS.map((id) => ({
    id,
    title: PRODUCTION_EVT001_SEMINAR_TITLES[id]!,
    panelistSlots: PRODUCTION_EVT001_PANELIST_SLOTS[id] ?? null,
  }));
}

/** Seminar masters as stored in production (including trailing space where applicable). */
export function productionEvt001SeminarMastersWithStoredWhitespace(): ProductionSeminarMasterRow[] {
  return productionEvt001SeminarMastersForTests().map((row) => ({
    ...row,
    title: PRODUCTION_EVT001_TITLES_WITH_TRAILING_SPACE.has(row.id)
      ? `${row.title} `
      : row.title,
  }));
}