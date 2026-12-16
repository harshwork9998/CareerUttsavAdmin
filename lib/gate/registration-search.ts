import { normalizeIndianMobileInput } from "@/lib/indian-mobile";

export const GATE_SEARCH_RESULT_LIMIT = 12;

export type GateSearchCandidate = {
  id: string;
  studentName: string;
  registrationNumber: string;
  phone: string;
  college: string;
  classLabel: string;
  status: string;
  checkedInToday: boolean;
};

export function rankGateSearchMatches(query: string, rows: GateSearchCandidate[]): GateSearchCandidate[] {
  const needle = query.trim().toLowerCase();
  const mobile = normalizeIndianMobileInput(query);
  const scored = rows.map((row) => {
    const name = row.studentName.toLowerCase();
    const pass = row.registrationNumber.toLowerCase();
    let score = 0;
    if (mobile && row.phone.replace(/\D/g, "").endsWith(mobile)) score = 300;
    else if (pass === needle || name === needle) score = 200;
    else if (pass.startsWith(needle) || name.startsWith(needle)) score = 100;
    else score = 10;
    return { row, score };
  });
  scored.sort((left, right) => right.score - left.score || left.row.studentName.localeCompare(right.row.studentName));
  return scored.slice(0, GATE_SEARCH_RESULT_LIMIT).map((item) => item.row);
}
