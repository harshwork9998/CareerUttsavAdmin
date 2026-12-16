import { describe, expect, it } from "vitest";

import { rankGateSearchMatches, type GateSearchCandidate } from "@/lib/gate/registration-search";

const rows: GateSearchCandidate[] = [
  {
    id: "1",
    studentName: "Anita Rao",
    registrationNumber: "CU-BLR-2026-00042",
    phone: "9845012345",
    college: "River College",
    classLabel: "12",
    status: "Confirmed",
    checkedInToday: false,
  },
  {
    id: "2",
    studentName: "Anitha Rao",
    registrationNumber: "CU-BLR-2026-00099",
    phone: "9845099999",
    college: "Hill School",
    classLabel: "11",
    status: "Confirmed",
    checkedInToday: true,
  },
];

describe("gate registration search ranking", () => {
  it("prefers an exact pass id and keeps the full mobile", () => {
    const matches = rankGateSearchMatches("cu-blr-2026-00042", rows);
    expect(matches[0]?.id).toBe("1");
    expect(matches[0]?.phone).toBe("9845012345");
  });

  it("matches a normalised Indian mobile", () => {
    const matches = rankGateSearchMatches("+91 98450-12345", rows);
    expect(matches[0]?.id).toBe("1");
    expect(matches[0]?.phone).toBe("9845012345");
  });

  it("returns at most 12 matches", () => {
    const many = Array.from({ length: 20 }, (_, index) => ({
      ...rows[0]!,
      id: String(index),
      studentName: `Student ${index}`,
    }));
    expect(rankGateSearchMatches("student", many)).toHaveLength(12);
  });
});