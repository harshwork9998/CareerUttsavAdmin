import {
  buildCareerUttsav2026EventSeminarFixture,
  CAREER_UTTSAV_2026_SEMINAR_CATALOGUE,
} from "@/lib/career-uttsav-2026-seminar-catalogue";

/** Career Uttsav 2026 fair dates (IST). */
export const CAREER_UTTSAV_2026_EVENT_START_DATE = "2026-12-19";
export const CAREER_UTTSAV_2026_EVENT_END_DATE = "2026-12-20";

/** Canonical evt-001 seminar rows with approved schedule metadata. */
export const CAREER_UTTSAV_2026_ARTWORK_EVENT_SEMINARS =
  buildCareerUttsav2026EventSeminarFixture();

export { CAREER_UTTSAV_2026_SEMINAR_CATALOGUE };