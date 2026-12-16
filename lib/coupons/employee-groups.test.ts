import { describe, expect, it } from "vitest";

import { normalizeEmployeeGroupName } from "@/lib/coupons/employee-groups";

describe("employee group names", () => {
  it("treats case and spacing as the same name and reserves system labels", () => {
    const first = normalizeEmployeeGroupName("  Volunteers  ");
    const second = normalizeEmployeeGroupName("VOLUNTEERS");
    expect(first.ok && second.ok && first.normalizedName === second.normalizedName).toBe(true);
    expect(normalizeEmployeeGroupName("Ungrouped").ok).toBe(false);
    expect(normalizeEmployeeGroupName("All Employees").ok).toBe(false);
    expect(normalizeEmployeeGroupName("").ok).toBe(false);
    expect(normalizeEmployeeGroupName("x".repeat(81)).ok).toBe(false);
  });
});
