import { describe, expect, it } from "vitest";

import {
  adminSpeakerPhotoIdentity,
  isSafeAdminSpeakerPhotoId,
} from "@/lib/server/admin-seminar-speaker-photo";
import {
  assertAdminSeminarSpeakerPhotoPath,
  buildAdminSeminarSpeakerPhotoObjectPath,
} from "@/lib/server/partner-portal-storage-paths";

describe("admin seminar speaker photo paths", () => {
  it("accepts only paths under the seminar-speakers prefix", () => {
    const speakerId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const path = `seminar-speakers/evt-1/sem-1/${speakerId}/file.png`;
    expect(assertAdminSeminarSpeakerPhotoPath(path, "evt-1", "sem-1", speakerId)).toBe(
      true
    );
    expect(
      assertAdminSeminarSpeakerPhotoPath(
        "partners/p1/speaker-photos/x/file.png",
        "evt-1",
        "sem-1",
        speakerId
      )
    ).toBe(false);
  });

  it("keeps a partner-seat speaker id instead of minting a new one", () => {
    const speakerId = "partner-seat-icfai-0";
    expect(isSafeAdminSpeakerPhotoId(speakerId)).toBe(true);
    expect(adminSpeakerPhotoIdentity(speakerId)).toBe(speakerId);
    expect(adminSpeakerPhotoIdentity("../escape")).not.toContain("..");
    const path = buildAdminSeminarSpeakerPhotoObjectPath(
      "evt-001",
      "sem-2026-02",
      speakerId,
      "png"
    );
    expect(
      assertAdminSeminarSpeakerPhotoPath(path, "evt-001", "sem-2026-02", speakerId)
    ).toBe(true);
  });
});