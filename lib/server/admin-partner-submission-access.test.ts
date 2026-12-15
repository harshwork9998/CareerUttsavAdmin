import { beforeEach, describe, expect, it, vi } from "vitest";

import { ROLE_ID_BY_NAME } from "@/constants";
import type { User } from "@/types";

vi.mock("@/lib/server/admin-user-service", () => ({
  findAdminUserById: vi.fn(),
  getAdminUserAuthVersion: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
}));

vi.mock("@/lib/server/partner-service", () => ({
  getPartnerByIdForApi: vi.fn(),
}));

vi.mock("@/lib/server/partner-portal-submission-write", () => ({
  writePartnerPortalSubmission: vi.fn(),
}));

vi.mock("@/lib/server/admin-partner-file-upload", () => ({
  uploadAdminPartnerFile: vi.fn(),
}));

import { POST as saveSubmission } from "@/app/api/partners/[id]/submissions/route";
import { POST as uploadDocument } from "@/app/api/partners/[id]/portal-documents/[kind]/upload/route";
import { uploadAdminPartnerFile } from "@/lib/server/admin-partner-file-upload";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
} from "@/lib/server/admin-session";
import {
  findAdminUserById,
  getAdminUserAuthVersion,
} from "@/lib/server/admin-user-service";
import { getPartnerByIdForApi } from "@/lib/server/partner-service";
import { writePartnerPortalSubmission } from "@/lib/server/partner-portal-submission-write";
import { cookies } from "next/headers";

function user(role: User["role"], id: string): User {
  return {
    id,
    name: role,
    email: `${role}@careeruttsav.test`,
    role,
    roleId: ROLE_ID_BY_NAME[role],
    status: "Active",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("admin submission access", () => {
  beforeEach(() => {
    process.env.ADMIN_SESSION_SECRET = "test-admin-session-secret-value";
    vi.mocked(getAdminUserAuthVersion).mockResolvedValue(0);
    vi.mocked(findAdminUserById).mockReset();
    vi.mocked(writePartnerPortalSubmission).mockReset();
    vi.mocked(uploadAdminPartnerFile).mockReset();
    vi.mocked(getPartnerByIdForApi).mockResolvedValue({ id: "partner-001" } as never);
    vi.mocked(cookies).mockResolvedValue({
      get: () => undefined,
    } as never);
  });

  function signIn(account: User) {
    vi.mocked(findAdminUserById).mockResolvedValue(account);
    vi.mocked(cookies).mockResolvedValue({
      get: (name: string) =>
        name === ADMIN_SESSION_COOKIE
          ? { value: createAdminSessionToken({ userId: account.id }) }
          : undefined,
    } as never);
  }

  it("rejects a signed-out submission and upload", async () => {
    const save = await saveSubmission(
      new Request("http://localhost/api/partners/partner-001/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "set_field",
          field: "portalFasciaName",
          value: "Board",
        }),
      }),
      { params: Promise.resolve({ id: "partner-001" }) }
    );
    const upload = await uploadDocument(
      new Request("http://localhost/api/partners/partner-001/portal-documents/logo/upload", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "partner-001", kind: "logo" }) }
    );
    expect(save.status).toBe(401);
    expect(upload.status).toBe(401);
    expect(writePartnerPortalSubmission).not.toHaveBeenCalled();
    expect(uploadAdminPartnerFile).not.toHaveBeenCalled();
  });

  it.each(["gate_operator", "food_operator"] as const)(
    "rejects a %s session before any submission write",
    async (role) => {
      signIn(user(role, `usr-${role}`));
      const response = await saveSubmission(
        new Request("http://localhost/api/partners/partner-001/submissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            op: "set_field",
            field: "portalFasciaName",
            value: "Board",
          }),
        }),
        { params: Promise.resolve({ id: "partner-001" }) }
      );
      expect(response.status).toBe(403);
      expect(writePartnerPortalSubmission).not.toHaveBeenCalled();
      expect(getPartnerByIdForApi).not.toHaveBeenCalled();
    }
  );

  it("lets a regular admin user reach the submission write", async () => {
    signIn(user("user", "usr-regular"));
    vi.mocked(writePartnerPortalSubmission).mockResolvedValue({
      ok: true,
      partner: {
        id: "partner-001",
        name: "Disposable University",
        portalFasciaName: "Board",
      } as never,
    });
    const response = await saveSubmission(
      new Request("http://localhost/api/partners/partner-001/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "set_field",
          field: "portalFasciaName",
          value: "Board",
        }),
      }),
      { params: Promise.resolve({ id: "partner-001" }) }
    );
    expect(response.status).toBe(200);
    expect(writePartnerPortalSubmission).toHaveBeenCalledWith(
      "partner-001",
      expect.objectContaining({ op: "set_field", field: "portalFasciaName", value: "Board" })
    );
  });
});
