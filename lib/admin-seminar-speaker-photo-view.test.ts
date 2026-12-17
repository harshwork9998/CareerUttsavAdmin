import { describe, expect, it } from "vitest";

import { displayedSpeakerPhotoPlan } from "@/lib/admin-seminar-speaker-photo-view";
import { speakerDetailPatch } from "@/lib/seminar-admin-speaker-validation";
import { planModeratorSave } from "@/lib/server/seminar-panelist-seat-service";
import type { SeminarSpeaker } from "@/types";

const moderator: SeminarSpeaker = {
  id: "mod-sudharshan",
  name: "Sudharshan",
  designation: "Host",
  organization: "Career Uttsav",
  contact: "9886012222",
  status: "Confirmed",
  photoStorageProvider: "supabase",
  photoStorageBucket: "career-uttsav",
  photoStoragePath: "seminar-speakers/evt-001/sem-2026-02/mod-sudharshan/portrait.png",
  photoUrl: "",
};

describe("moderator stage photograph", () => {
  it("resolves a saved moderator photograph without a partner", () => {
    expect(displayedSpeakerPhotoPlan({ speaker: moderator })).toEqual({
      kind: "admin",
      speakerId: "mod-sudharshan",
      storageBucket: "career-uttsav",
      storagePath: moderator.photoStoragePath,
    });
  });

  it("keeps that photograph after the moderator record is saved and reloaded", () => {
    const planned = planModeratorSave({
      existingRoster: null,
      eventId: "evt-001",
      seminarId: "sem-2026-02",
      moderator,
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok || !planned.nextRoster.moderator) return;
    expect(
      displayedSpeakerPhotoPlan({ speaker: planned.nextRoster.moderator })
    ).toMatchObject({ kind: "admin", speakerId: "mod-sudharshan" });
  });

  it("shows the replacement and returns to an empty circle when the photograph is removed", () => {
    const replaced = {
      ...moderator,
      ...speakerDetailPatch({
        id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        photoStorageProvider: "supabase",
        photoStorageBucket: "career-uttsav",
        photoStoragePath: "seminar-speakers/evt-001/sem-2026-02/mod-sudharshan/new.png",
        photoUrl: "",
      }),
    };
    expect(replaced.id).toBe("mod-sudharshan");
    expect(displayedSpeakerPhotoPlan({ speaker: replaced }).kind).toBe("admin");
    expect(
      displayedSpeakerPhotoPlan({
        speaker: {
          ...replaced,
          ...speakerDetailPatch({
            photoUrl: "",
            photoStorageProvider: undefined,
            photoStorageBucket: "",
            photoStoragePath: "",
          }),
        },
      })
    ).toEqual({ kind: "empty" });
  });

  it("still opens a partner-linked panelist photograph through the partner record", () => {
    expect(
      displayedSpeakerPhotoPlan({
        partnerId: "partner-1",
        speaker: {
          id: "partner-seat-partner-1-0",
          portalSpeakerId: "portal-speaker-1",
          photoStorageProvider: "supabase",
          photoStorageBucket: "career-uttsav",
          photoStoragePath: "partners/partner-1/speaker_photo/portal-speaker-1/photo.png",
        },
      })
    ).toEqual({
      kind: "partner",
      partnerId: "partner-1",
      speakerId: "portal-speaker-1",
    });
    expect(
      displayedSpeakerPhotoPlan({
        partnerId: "partner-1",
        speaker: {
          id: "partner-seat-partner-1-0",
          portalSpeakerId: "portal-speaker-1",
          photoStorageProvider: "supabase",
          photoStorageBucket: "career-uttsav",
          photoStoragePath: "seminar-speakers/evt-001/sem-2026-02/portal-speaker-1/photo.png",
        },
      }).kind
    ).toBe("partner");
  });
});
