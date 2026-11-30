import { describe, expect, it } from "vitest";

import { speakerStageLabel } from "@/lib/seminar-display";

describe("speakerStageLabel", () => {
  it("formats name and institution", () => {
    expect(
      speakerStageLabel({ name: "Sripal Jain", organization: "Career Uttsav" })
    ).toBe("Sripal Jain (Career Uttsav)");
  });

  it("uses partner reserve placeholder when name missing", () => {
    expect(
      speakerStageLabel({
        organization: "Jain University",
        partnerReserveLabel: "Reserved: Jain University",
      })
    ).toBe("Jain University");
  });
});