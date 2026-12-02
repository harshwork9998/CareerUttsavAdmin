import { describe, expect, it, vi } from "vitest";

import { INDIAN_MOBILE_ERROR } from "@/lib/indian-mobile";
import {
  PARTNER_JOURNEY_NEW_SPOC,
  linkRelationshipOwnerSpoc,
  mergeSpocIntoList,
  validateChapter1SpocFields,
} from "@/lib/partner-journey-spoc";
import type { Spoc } from "@/types";

const existing: Spoc = {
  id: "spoc-existing",
  name: "Existing Owner",
  organization: "CU Org",
  phone: "919876543210",
  email: "existing@example.com",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("validateChapter1SpocFields", () => {
  it("accepts an existing SPOC selection", () => {
    expect(
      validateChapter1SpocFields({
        spocChoice: existing.id,
        spocs: [existing],
        managerName: "",
        spocOrganization: "",
        managerPhone: "",
        managerEmail: "",
      })
    ).toEqual({});
  });

  it("requires Create new SPOC field values", () => {
    const errors = validateChapter1SpocFields({
      spocChoice: PARTNER_JOURNEY_NEW_SPOC,
      spocs: [existing],
      managerName: "",
      spocOrganization: "",
      managerPhone: "",
      managerEmail: "",
    });
    expect(errors.mName).toBe("Required");
    expect(errors.mOrg).toBe("Required");
    expect(errors.mPhone).toBe("Required");
    expect(errors.mEmail).toBe("Required");
  });

  it("does not reject NEW_SPOC as an invalid dropdown value", () => {
    const errors = validateChapter1SpocFields({
      spocChoice: PARTNER_JOURNEY_NEW_SPOC,
      spocs: [existing],
      managerName: "Meera",
      spocOrganization: "Acme",
      managerPhone: "9876543210",
      managerEmail: "meera@example.com",
    });
    expect(errors.spoc).toBeUndefined();
  });

  it("flags invalid mobile and email for a new SPOC", () => {
    const errors = validateChapter1SpocFields({
      spocChoice: PARTNER_JOURNEY_NEW_SPOC,
      spocs: [existing],
      managerName: "Meera",
      spocOrganization: "Acme",
      managerPhone: "123",
      managerEmail: "not-an-email",
    });
    expect(errors.mPhone).toBe(INDIAN_MOBILE_ERROR);
    expect(errors.mEmail).toBe("Enter a valid email");
  });

  it("rejects unknown spoc ids", () => {
    expect(
      validateChapter1SpocFields({
        spocChoice: "missing",
        spocs: [existing],
        managerName: "",
        spocOrganization: "",
        managerPhone: "",
        managerEmail: "",
      }).spoc
    ).toBe("Select a SPOC");
  });
});

describe("linkRelationshipOwnerSpoc", () => {
  it("links an existing directory SPOC without calling create", async () => {
    const createSpoc = vi.fn();
    const result = await linkRelationshipOwnerSpoc(
      {
        spocChoice: existing.id,
        spocs: [existing],
        managerName: "ignored",
        spocOrganization: "",
        managerPhone: "",
        managerEmail: "",
        requireComplete: true,
      },
      { createSpoc }
    );
    expect(result).toMatchObject({
      ok: true,
      spocId: existing.id,
      managerEmail: existing.email,
    });
    expect(createSpoc).not.toHaveBeenCalled();
  });

  it("creates a SPOC and returns the saved record", async () => {
    const created: Spoc = {
      ...existing,
      id: "spoc-new",
      name: "New Owner",
      email: "new@example.com",
    };
    const createSpoc = vi.fn(async () => created);
    const result = await linkRelationshipOwnerSpoc(
      {
        spocChoice: PARTNER_JOURNEY_NEW_SPOC,
        spocs: [existing],
        managerName: "New Owner",
        spocOrganization: "CU Org",
        managerPhone: "9876543210",
        managerEmail: "new@example.com",
        requireComplete: true,
      },
      { createSpoc }
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.spocId).toBe("spoc-new");
      expect(result.createdSpoc?.id).toBe("spoc-new");
    }
    expect(createSpoc).toHaveBeenCalledWith({
      name: "New Owner",
      organization: "CU Org",
      phone: "9876543210",
      email: "new@example.com",
    });
  });

  it("surfaces API failures without throwing", async () => {
    const createSpoc = vi.fn(async () => {
      throw new Error("Another SPOC already uses this email");
    });
    const result = await linkRelationshipOwnerSpoc(
      {
        spocChoice: PARTNER_JOURNEY_NEW_SPOC,
        spocs: [],
        managerName: "Dup",
        spocOrganization: "Org",
        managerPhone: "9876543210",
        managerEmail: "dup@example.com",
        requireComplete: true,
      },
      { createSpoc }
    );
    expect(result).toEqual({
      ok: false,
      error: "Another SPOC already uses this email",
    });
  });
});

describe("mergeSpocIntoList", () => {
  it("prepends a new SPOC and keeps list sorted", () => {
    const older: Spoc = { ...existing, id: "b", name: "Zara" };
    const merged = mergeSpocIntoList(
      [older],
      { ...existing, id: "a", name: "Ashok" }
    );
    expect(merged.map((s) => s.name)).toEqual(["Ashok", "Zara"]);
  });

  it("updates an existing row when the email upsert returns the same id", () => {
    const merged = mergeSpocIntoList([existing], {
      ...existing,
      name: "Renamed Owner",
    });
    expect(merged).toHaveLength(1);
    expect(merged[0]?.name).toBe("Renamed Owner");
  });
});