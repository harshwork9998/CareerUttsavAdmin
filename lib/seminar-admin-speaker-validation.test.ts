import { describe, expect, it } from "vitest";

import { validateAdminSeminarSpeakerForSave } from "@/lib/seminar-admin-speaker-validation";

describe("admin seminar speaker validation", () => {
  it("requires core fields for manual speakers", () => {
    const result = validateAdminSeminarSpeakerForSave({
      speaker: {
        id: "sp-1",
        name: "A",
        organization: "",
        designation: "",
        contact: "9876543210",
        status: "Invited",
      },
      partnerLinked: false,
    });
    expect(result.ok).toBe(false);
  });

  it("accepts optional introduction and linkedin", () => {
    const result = validateAdminSeminarSpeakerForSave({
      speaker: {
        id: "sp-1",
        name: "Sripal Jain",
        organization: "Career Uttsav",
        designation: "Director",
        contact: "9876543210",
        linkedinProfile: "https://linkedin.com/in/sripal",
        status: "Invited",
      },
      partnerLinked: false,
    });
    expect(result.ok).toBe(true);
  });

  it("locks organization on partner-linked seats", () => {
    const result = validateAdminSeminarSpeakerForSave({
      speaker: {
        id: "sp-1",
        name: "Faculty",
        organization: "Jain University",
        designation: "Dean",
        contact: "9876543210",
        status: "Invited",
      },
      partnerLinked: true,
    });
    expect(result.ok).toBe(true);
  });
});