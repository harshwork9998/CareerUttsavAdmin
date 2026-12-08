import type { EventSeminar } from "@/types";

export const CAREER_UTTSAV_2026_EVENT_ID = "evt-001";

/** Historical preference title — not an active evt-001 seminar master after catalogue refresh. */
export const HISTORICAL_FUNDING_SEMINAR_TITLE =
  "How to Fund Your Higher Education" as const;

export const HISTORICAL_FUNDING_FILTER_LABEL = `${HISTORICAL_FUNDING_SEMINAR_TITLE} — Historical`;

export type CareerUttsav2026SeminarCatalogueEntry = {
  id: string;
  artworkNumber: number;
  mainTitle: string;
  subtitle: string;
  /** User-facing preference / registration title (matches approved artwork). */
  preferenceTitle: string;
  description: string;
  date: "2026-12-19" | "2026-12-20";
  startTime: string;
  endTime: string;
  hall: number;
  panelistSlots: number;
};

function entry(
  input: Omit<CareerUttsav2026SeminarCatalogueEntry, "preferenceTitle"> & {
    preferenceTitle?: string;
  }
): CareerUttsav2026SeminarCatalogueEntry {
  const preferenceTitle =
    input.preferenceTitle ?? `${input.mainTitle}: ${input.subtitle}`;
  return { ...input, preferenceTitle };
}

/**
 * Approved active catalogue for evt-001 (14 seminars).
 * Production database titles may differ in casing/punctuation; identity is by seminar id.
 */
export const CAREER_UTTSAV_2026_SEMINAR_CATALOGUE: readonly CareerUttsav2026SeminarCatalogueEntry[] =
  [
    entry({
      id: "sem-2026-01",
      artworkNumber: 1,
      mainTitle: "Do What You Love",
      subtitle: "Passion, Purpose & Profession",
      description:
        "Explore how passion, purpose and profession can align when you plan your next steps after school.",
      date: "2026-12-19",
      startTime: "09:30",
      endTime: "11:15",
      hall: 1,
      panelistSlots: 0,
    }),
    entry({
      id: "sem-2026-02",
      artworkNumber: 2,
      mainTitle: "Engineering Next",
      subtitle: "New-Age Branches & Careers",
      description:
        "Discover emerging engineering branches, skills and career paths beyond the traditional options.",
      date: "2026-12-19",
      startTime: "11:30",
      endTime: "12:45",
      hall: 1,
      panelistSlots: 4,
    }),
    entry({
      id: "sem-2026-03",
      artworkNumber: 3,
      mainTitle: "Design & Architecture",
      subtitle: "Creativity Meets Technology",
      description:
        "See how design and architecture careers blend creativity, technology and real-world problem solving.",
      date: "2026-12-19",
      startTime: "11:50",
      endTime: "12:50",
      hall: 2,
      panelistSlots: 3,
    }),
    entry({
      id: "sem-2026-04",
      artworkNumber: 4,
      mainTitle: "Management Reimagined",
      subtitle: "Building Future Leaders",
      description:
        "Understand modern management education and the leadership skills employers value today.",
      date: "2026-12-19",
      startTime: "13:05",
      endTime: "14:20",
      hall: 1,
      panelistSlots: 4,
    }),
    entry({
      id: "sem-2026-05",
      artworkNumber: 5,
      mainTitle: "Liberal Arts",
      subtitle: "Careers, Myths & Facts",
      description:
        "Separate myth from fact about liberal arts pathways and the careers they can open up.",
      date: "2026-12-19",
      startTime: "13:10",
      endTime: "14:10",
      hall: 2,
      panelistSlots: 3,
    }),
    entry({
      id: "sem-2026-06",
      artworkNumber: 6,
      mainTitle: "Commerce & Finance",
      subtitle: "Future Careers & FinTech",
      description:
        "Explore commerce, finance and FinTech careers in a fast-changing digital economy.",
      date: "2026-12-19",
      startTime: "14:35",
      endTime: "15:50",
      hall: 1,
      panelistSlots: 4,
    }),
    entry({
      id: "sem-2026-07",
      artworkNumber: 7,
      mainTitle: "Study Abroad",
      subtitle: "Global Pathways & Opportunities",
      description:
        "Learn about study-abroad pathways, admissions, scholarships and planning your global education.",
      date: "2026-12-19",
      startTime: "14:30",
      endTime: "15:30",
      hall: 2,
      panelistSlots: 3,
    }),
    entry({
      id: "sem-2026-08",
      artworkNumber: 8,
      mainTitle: "Medicine & Health Sciences",
      subtitle: "Career Choices – Myths & Facts",
      description:
        "Get clarity on medicine and health-science careers, entrances and pathways in India and abroad.",
      date: "2026-12-20",
      startTime: "10:15",
      endTime: "11:35",
      hall: 1,
      panelistSlots: 4,
    }),
    entry({
      id: "sem-2026-09",
      artworkNumber: 9,
      mainTitle: "Building a Career in Law",
      subtitle: "Emerging Opportunities",
      description:
        "Understand law as a career, including emerging opportunities beyond traditional courtroom roles.",
      date: "2026-12-20",
      startTime: "10:30",
      endTime: "11:30",
      hall: 2,
      panelistSlots: 3,
    }),
    entry({
      id: "sem-2026-10",
      artworkNumber: 10,
      mainTitle: "Entrepreneurship & Leadership",
      subtitle: "Startups & Innovation",
      description:
        "Hear from leaders and innovators about startups, entrepreneurship and building bold career journeys.",
      date: "2026-12-20",
      startTime: "11:50",
      endTime: "13:05",
      hall: 1,
      panelistSlots: 4,
    }),
    entry({
      id: "sem-2026-11",
      artworkNumber: 11,
      mainTitle: "Serving the Nation in Uniform",
      subtitle: "Careers in Defence Services",
      description:
        "Learn about careers in India's defence services, selection pathways and life in uniform.",
      date: "2026-12-20",
      startTime: "11:50",
      endTime: "12:50",
      hall: 2,
      panelistSlots: 0,
    }),
    entry({
      id: "sem-2026-12",
      artworkNumber: 12,
      mainTitle: "Engineering in the Age of AI",
      subtitle: "Future Technologies & Careers",
      description:
        "Explore how AI and future technologies are reshaping engineering education and careers.",
      date: "2026-12-20",
      startTime: "13:25",
      endTime: "14:40",
      hall: 1,
      panelistSlots: 4,
    }),
    entry({
      id: "sem-2026-13",
      artworkNumber: 13,
      mainTitle: "Beyond the Usual",
      subtitle: "Exploring Offbeat Careers",
      description:
        "Discover unconventional careers and pathways students rarely hear about in school.",
      date: "2026-12-20",
      startTime: "13:15",
      endTime: "15:15",
      hall: 2,
      panelistSlots: 3,
    }),
    entry({
      id: "sem-2026-14",
      artworkNumber: 14,
      mainTitle: "The Art & Science of Acing Board Exams",
      subtitle: "Planning, Practice & Performance",
      description:
        "Practical guidance on planning, practice and performance for board exams.",
      date: "2026-12-20",
      startTime: "15:15",
      endTime: "16:30",
      hall: 1,
      panelistSlots: 0,
    }),
  ];

export const CAREER_UTTSAV_2026_SEMINAR_IDS = CAREER_UTTSAV_2026_SEMINAR_CATALOGUE.map(
  (row) => row.id
);

export const CAREER_UTTSAV_2026_PREFERENCE_TITLES = CAREER_UTTSAV_2026_SEMINAR_CATALOGUE.map(
  (row) => row.preferenceTitle
) as readonly string[];

const catalogueById = new Map(
  CAREER_UTTSAV_2026_SEMINAR_CATALOGUE.map((row) => [row.id, row])
);

export function getCareerUttsav2026SeminarById(
  id: string
): CareerUttsav2026SeminarCatalogueEntry | undefined {
  return catalogueById.get(id);
}

export function careerUttsav2026SeminarToEventSeminar(
  row: CareerUttsav2026SeminarCatalogueEntry
): EventSeminar {
  return {
    id: row.id,
    title: row.preferenceTitle,
    date: row.date,
    startTime: row.startTime,
    endTime: row.endTime,
    hall: row.hall,
    panelistSlots: row.panelistSlots,
  };
}

export function buildCareerUttsav2026EventSeminarFixture(): EventSeminar[] {
  return CAREER_UTTSAV_2026_SEMINAR_CATALOGUE.map(careerUttsav2026SeminarToEventSeminar);
}