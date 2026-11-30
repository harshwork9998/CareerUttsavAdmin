import { describe, expect, it } from "vitest";

import { assertAdminSeminarSpeakerPhotoPath } from "@/lib/server/partner-portal-storage-paths";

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
});