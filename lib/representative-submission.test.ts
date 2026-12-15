import { describe, expect, it } from "vitest";

import {
  collectRepresentativeSubmission,
  REPRESENTATIVE_MAX_ERROR,
} from "@/lib/representative-submission";

describe("collectRepresentativeSubmission", () => {
  it("accepts people up to the allocated maximum", () => {
    const result = collectRepresentativeSubmission(
      [
        {
          name: "Ada",
          designation: "Leadership / Management",
          phone: "9886010001",
        },
      ],
      1
    );
    expect(result.ok).toBe(true);
  });

  it("rejects a representative past the allocation", () => {
    const result = collectRepresentativeSubmission(
      [
        {
          name: "Ada",
          designation: "Leadership / Management",
          phone: "9886010001",
        },
        {
          name: "Bo",
          designation: "Admissions / Marketing",
          phone: "9886010002",
        },
      ],
      1
    );
    expect(result).toEqual({ ok: false, error: REPRESENTATIVE_MAX_ERROR });
  });
});
