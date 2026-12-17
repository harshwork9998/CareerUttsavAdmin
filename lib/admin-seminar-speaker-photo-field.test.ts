import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { mergeStoredSpeakerPhotoField } from "@/lib/server/seminar-speaker-claim";

describe("admin speaker photograph field", () => {
  const field = readFileSync(
    join(process.cwd(), "features/seminars/admin-seminar-speaker-photo.tsx"),
    "utf8"
  );
  const dialog = readFileSync(
    join(process.cwd(), "features/seminars/seminars-view.tsx"),
    "utf8"
  );

  it("shows upload, replace, remove, and preview for a partner-linked speaker", () => {
    expect(field).not.toMatch(/if \(partnerId\) \{\s*return \(/);
    expect(field).toContain('type="file"');
    expect(field).toContain("Upload photo");
    expect(field).toContain("Replace photo");
    expect(field).toContain("Remove photo");
    expect(field).toContain("/api/seminar-rosters/speaker-photo/upload");
    expect(field).toContain("No photo");
    expect(field).not.toContain("id: payload?.speakerId");
    expect(dialog).toContain("onFocusOutside");
    expect(dialog).toContain("onPointerDownOutside");
    expect(dialog).toContain("const { id: _ignoredSpeakerId, ...details } = patch");
    expect(dialog).toContain("<AdminSeminarSpeakerPhotoField");
    expect(dialog).toContain("Speaker photograph (optional)");
  });

  it("clears a photograph only when the save sends an empty value", () => {
    expect(mergeStoredSpeakerPhotoField(undefined, "partners/p/speaker_photo/s/a.png")).toBe(
      "partners/p/speaker_photo/s/a.png"
    );
    expect(mergeStoredSpeakerPhotoField("", "partners/p/speaker_photo/s/a.png")).toBeUndefined();
    expect(
      mergeStoredSpeakerPhotoField(
        "seminar-speakers/evt/sem/spk/new.png",
        "partners/p/speaker_photo/s/a.png"
      )
    ).toBe("seminar-speakers/evt/sem/spk/new.png");
  });
});