/** Approved evt-001 seminar IDs for the active 14-session catalogue. */
export const EXPECTED_SEMINAR_IDS = [
  "sem-2026-01",
  "sem-2026-02",
  "sem-2026-03",
  "sem-2026-04",
  "sem-2026-05",
  "sem-2026-06",
  "sem-2026-07",
  "sem-2026-08",
  "sem-2026-09",
  "sem-2026-10",
  "sem-2026-11",
  "sem-2026-12",
  "sem-2026-13",
  "sem-2026-14",
] as const;

export const TARGET_EVENT_ID = "evt-001";

/** Verified production Defence seminar master (evt-001). */
export const DEFENCE_SEMINAR_ID = "sem-2026-11";

/** Verified evt-001 Defence seminar master title (sem-2026-11). */
export const EXPECTED_DEFENCE_MASTER_TITLE =
  "SERVING THE NATION IN UNIFORM - Careers in Defence services";

export const FUNDING_SEMINAR_TITLE = "How to Fund Your Higher Education";

/**
 * Registrations approved for Defence → Funding title correction (unlinked funding).
 * Production registration numbers (not internal UUIDs).
 */
export const APPROVED_FUNDING_CORRECTION_REGISTRATION_NUMBERS = [
  "CU-BLR-2026-00247",
  "CU-BLR-2026-00328",
  "CU-BLR-2026-00343",
  "CU-BLR-2026-00420",
  "CU-BLR-2026-00449",
] as const;

/** Case-insensitive, trim, collapse internal whitespace. */
export function normalizeTitleKey(title: string): string {
  return title
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** Curly vs straight apostrophe for explicit alias keys only. */
export function aliasKeysForLiteral(title: string): string[] {
  const base = normalizeTitleKey(title);
  const keys = new Set<string>([base]);
  const straight = title.replace(/\u2019/g, "'").replace(/\u2018/g, "'");
  const curly = title.replace(/'/g, "\u2019");
  keys.add(normalizeTitleKey(straight));
  keys.add(normalizeTitleKey(curly));
  return [...keys];
}

type AliasEntry = { legacyTitle: string; seminarIds: string[] };

const APPROVED_ALIAS_ENTRIES: AliasEntry[] = [
  { legacyTitle: "Do What You Love, Love What You Do", seminarIds: ["sem-2026-01"] },
  {
    legacyTitle: "Engineering Next: What\u2019s Ahead?",
    seminarIds: ["sem-2026-02"],
  },
  { legacyTitle: "Design, Architecture & Creative Careers", seminarIds: ["sem-2026-03"] },
  { legacyTitle: "The Future of Management Careers", seminarIds: ["sem-2026-04"] },
  { legacyTitle: "Liberal Arts: Careers Without Limits", seminarIds: ["sem-2026-05"] },
  { legacyTitle: "Careers in Commerce & Finance", seminarIds: ["sem-2026-06"] },
  { legacyTitle: "Your Journey to Study Abroad", seminarIds: ["sem-2026-07"] },
  { legacyTitle: "Careers in Medicine & Health Sciences", seminarIds: ["sem-2026-08"] },
  { legacyTitle: "Building a Successful Career in Law", seminarIds: ["sem-2026-09"] },
  { legacyTitle: "Startups, Leadership & Entrepreneurship", seminarIds: ["sem-2026-10"] },
  { legacyTitle: "Engineering: Careers of the Future", seminarIds: ["sem-2026-12"] },
  { legacyTitle: "Careers Beyond the Usual", seminarIds: ["sem-2026-13"] },
  { legacyTitle: "How to Score Better in Board Exams?", seminarIds: ["sem-2026-14"] },
  { legacyTitle: "Evolving Pathways in Management Education", seminarIds: ["sem-2026-04"] },
  {
    legacyTitle: "Commerce and Finance - Careers in a Changing World",
    seminarIds: ["sem-2026-06"],
  },
  {
    legacyTitle:
      "Entrepreneurship, Leadership and Startups: Building Your Own Journey",
    seminarIds: ["sem-2026-10"],
  },
  { legacyTitle: "All about Overseas Education", seminarIds: ["sem-2026-07"] },
  { legacyTitle: "How to score well in Board Exams?", seminarIds: ["sem-2026-14"] },
  { legacyTitle: "Making a Successful Career in Law", seminarIds: ["sem-2026-09"] },
  { legacyTitle: "Liberated careers with liberal arts", seminarIds: ["sem-2026-05"] },
  { legacyTitle: "Offbeat Careers", seminarIds: ["sem-2026-13"] },
  { legacyTitle: "Beyond the Usual Offbeat Career Paths", seminarIds: ["sem-2026-13"] },
  {
    legacyTitle: "Design, Architecture - Creativity with Purpose",
    seminarIds: ["sem-2026-03"],
  },
  {
    legacyTitle: "Medicine and Health Sciences - Pathways in India and Abroad",
    seminarIds: ["sem-2026-08"],
  },
  { legacyTitle: "Medicine in the 21st century", seminarIds: ["sem-2026-08"] },
  { legacyTitle: "Is CA / CS My Cup of Tea?", seminarIds: ["sem-2026-06"] },
  { legacyTitle: "Design in the Digital World", seminarIds: ["sem-2026-03"] },
  {
    legacyTitle: "Designing a Career in world of fashion",
    seminarIds: ["sem-2026-03"],
  },
  {
    legacyTitle: "Careers in Management & Entrepreneurship",
    seminarIds: ["sem-2026-04", "sem-2026-10"],
  },
  {
    legacyTitle: "Real Careers with Artificial Intelligence",
    seminarIds: ["sem-2026-12"],
  },
  {
    legacyTitle: "New-age Engineering Careers",
    seminarIds: ["sem-2026-02", "sem-2026-12"],
  },
  { legacyTitle: "New age skills to build at 16", seminarIds: ["sem-2026-13"] },
  {
    legacyTitle: "How to select a stream – Art – Science – Commerce?",
    seminarIds: ["sem-2026-13"],
  },
  {
    legacyTitle: "How to Choose the right Boarding School?",
    seminarIds: ["sem-2026-13"],
  },
  { legacyTitle: "How sustainable are sustainable careers?", seminarIds: ["sem-2026-13"] },
  {
    legacyTitle: "If Career Plan A fails, remember there are 25 more letters",
    seminarIds: ["sem-2026-13"],
  },
];

export function buildApprovedAliasMap(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const entry of APPROVED_ALIAS_ENTRIES) {
    for (const key of aliasKeysForLiteral(entry.legacyTitle)) {
      const existing = map.get(key);
      if (existing) {
        const merged = [...new Set([...existing, ...entry.seminarIds])];
        map.set(key, merged);
      } else {
        map.set(key, [...entry.seminarIds]);
      }
    }
  }
  return map;
}

/** Approved legacy title rows (36). */
export const APPROVED_ALIAS_COUNT = 36;