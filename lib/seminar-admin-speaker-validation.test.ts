import { describe, expect, it } from "vitest";

import {
  ADMIN_SPEAKER_DESIGNATION_REQUIRED,
  ADMIN_SPEAKER_INSTITUTION_REQUIRED,
  ADMIN_SPEAKER_MOBILE_REQUIRED,
  ADMIN_SPEAKER_NAME_REQUIRED,
  moderatorSaveBlockReason,
  speakerDetailPatch,
  validateAdminSeminarSpeakerForSave,
} from "@/lib/seminar-admin-speaker-validation";
import { INDIAN_MOBILE_ERROR } from "@/lib/indian-mobile";
import type { SeminarSpeaker } from "@/types";

const readyModerator: SeminarSpeaker = {
  id: "mod-1",
  name: "Ananya Rao",
  organization: "Independent Studio",
  designation: "Host",
  contact: "9886012222",
  status: "Invited",
};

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

describe("moderator save readiness", () => {
  it("enables save for valid details without a partner or photograph", () => {
    expect(moderatorSaveBlockReason(readyModerator)).toBeNull();
    expect(
      moderatorSaveBlockReason({
        ...readyModerator,
        partnerId: undefined,
        photoUrl: "",
        linkedinProfile: "   ",
        introduction: "",
      })
    ).toBeNull();
  });

  it("names the first missing mandatory field", () => {
    expect(moderatorSaveBlockReason({ ...readyModerator, name: "A" })).toBe(
      ADMIN_SPEAKER_NAME_REQUIRED
    );
    expect(moderatorSaveBlockReason({ ...readyModerator, designation: "" })).toBe(
      ADMIN_SPEAKER_DESIGNATION_REQUIRED
    );
    expect(moderatorSaveBlockReason({ ...readyModerator, organization: "" })).toBe(
      ADMIN_SPEAKER_INSTITUTION_REQUIRED
    );
    expect(moderatorSaveBlockReason({ ...readyModerator, contact: "" })).toBe(
      ADMIN_SPEAKER_MOBILE_REQUIRED
    );
    expect(moderatorSaveBlockReason({ ...readyModerator, contact: "12345" })).toBe(
      `Mobile number: ${INDIAN_MOBILE_ERROR}`
    );
  });

  it("keeps the moderator id when a photograph upload patches the speaker", () => {
    const uploaded = {
      ...readyModerator,
      ...speakerDetailPatch({
        id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        photoStorageBucket: "career-uttsav",
        photoStoragePath: "seminar-speakers/evt-1/sem-1/mod-1/photo.png",
        photoUrl: "",
      }),
    };
    expect(uploaded.id).toBe("mod-1");
    expect(uploaded.photoStoragePath).toContain("mod-1");
    expect(moderatorSaveBlockReason(uploaded)).toBeNull();
  });
});