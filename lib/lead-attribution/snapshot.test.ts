import { describe, expect, it } from "vitest";

import { registrationAttributionFromEstablishedRecord } from "@/lib/lead-attribution/snapshot";

describe("registrationAttributionFromEstablishedRecord", () => {
  it("allows empty lead sub-source when source and tracking code are set", () => {
    expect(
      registrationAttributionFromEstablishedRecord({
        leadSource: "Social Media",
        leadSubSource: "",
        attributionTrackingCode: "SOCIAL26",
      })
    ).toEqual({
      leadSource: "Social Media",
      leadSubSource: "",
      attributionTrackingCode: "SOCIAL26",
    });
  });

  it("rejects missing lead source", () => {
    expect(
      registrationAttributionFromEstablishedRecord({
        leadSource: "  ",
        leadSubSource: "",
        attributionTrackingCode: "SOCIAL26",
      })
    ).toBeNull();
  });

  it("rejects missing attribution tracking code", () => {
    expect(
      registrationAttributionFromEstablishedRecord({
        leadSource: "Social Media",
        leadSubSource: "",
        attributionTrackingCode: null,
      })
    ).toBeNull();
  });

  it("preserves overhead marketing attribution with sub-source", () => {
    expect(
      registrationAttributionFromEstablishedRecord({
        leadSource: "Overhead Marketing",
        leadSubSource: "Cabs",
        attributionTrackingCode: "CABS26",
      })
    ).toEqual({
      leadSource: "Overhead Marketing",
      leadSubSource: "Cabs",
      attributionTrackingCode: "CABS26",
    });
  });
});