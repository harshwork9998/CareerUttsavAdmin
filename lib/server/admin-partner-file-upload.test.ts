import { beforeEach, describe, expect, it, vi } from "vitest";

import { getPartnerPortalUploadStatus } from "@/lib/partner-portal-docs";
import { isBrowserPreviewableImage, PORTAL_UPLOAD_CONFLICT_MESSAGE } from "@/lib/partner-upload-policy";
import { uploadAdminPartnerFile } from "@/lib/server/admin-partner-file-upload";
import { resolvePortalDocumentAccessUrl } from "@/lib/server/partner-portal-document-access";
import { applyPortalSubmissionMutation } from "@/lib/server/partner-portal-submission-write";
import * as storage from "@/lib/server/partner-portal-storage";
import * as submissionWrite from "@/lib/server/partner-portal-submission-write";
import type { Partner, PartnerPortalDocument } from "@/types";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

function partnerWith(documents: PartnerPortalDocument[] = []): Partner {
  return {
    id: "partner-001",
    name: "Disposable University",
    city: "Bengaluru",
    state: "Karnataka",
    stage: "Confirmed",
    eventIds: ["evt-001"],
    eventPartnerships: [
      {
        eventId: "evt-001",
        deliverables: [
          { id: "d1", key: "fullPageWriteup", label: "Write-up", included: true },
          { id: "d2", key: "eventSouvenirAd", label: "Ad", included: true },
        ],
        seminarSlotCount: 1,
        representativeSlotCount: 1,
      },
    ],
    primaryContact: {
      name: "Asha Rao",
      designation: "Dean",
      phone: "9886010001",
      email: "asha@example.edu",
    },
    secondaryContact: { name: "", designation: "", phone: "", email: "" },
    relationshipOwner: {
      organization: "K2",
      managerName: "",
      managerPhone: "",
      managerEmail: "",
    },
    stageRemarks: [],
    portalDocuments: documents,
    portalFasciaName: "",
    portalWebsiteUrl: "",
    portalSmsContent: "",
    portalSeminarSpeakers: [],
    portalRepresentatives: [],
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
  };
}

describe("admin partner file upload against mocked storage", () => {
  let partner: Partner;
  let liveToken = "";
  const uploads: { path: string; bytes: Buffer }[] = [];
  const removed: string[] = [];

  beforeEach(() => {
    vi.restoreAllMocks();
    partner = partnerWith();
    liveToken = "";
    uploads.length = 0;
    removed.length = 0;
    const client = {
      storage: {
        from: () => ({
          upload: async (path: string, body: Buffer) => {
            uploads.push({ path, bytes: Buffer.from(body) });
            return { error: null };
          },
        }),
      },
    };
    vi.spyOn(storage, "assertPortalStorageConfigured").mockReturnValue({
      ok: true,
      client: client as never,
      bucket: "partner-portal-assets",
      projectRef: "example-ref",
    });
    vi.spyOn(storage, "verifyPortalStorageObject").mockImplementation(async (_bucket, path) => ({
      ok: true,
      info: {
        size: uploads.find((row) => row.path === path)?.bytes.length ?? 1,
        mimeType: path.endsWith(".pdf") ? "application/pdf" : "image/png",
      },
    }));
    vi.spyOn(storage, "removePortalStorageObject").mockImplementation(async (_bucket, path) => {
      removed.push(path);
    });
    vi.spyOn(storage, "createPortalDocumentReadUrl").mockImplementation(
      async (_bucket, path) => `https://storage.test/read/${path}`
    );
    vi.spyOn(submissionWrite, "writePartnerPortalSubmission").mockImplementation(
      async (_id, mutation) => {
        if (mutation.op === "upsert_document" && mutation.ifMatchToken !== undefined) {
          if (mutation.ifMatchToken !== liveToken) {
            return {
              ok: false,
              status: 409,
              error: PORTAL_UPLOAD_CONFLICT_MESSAGE,
              partner,
            };
          }
        }
        const applied = applyPortalSubmissionMutation(
          {
            portalDocuments: [...(partner.portalDocuments ?? [])],
            portalFasciaName: partner.portalFasciaName ?? "",
            portalWebsiteUrl: partner.portalWebsiteUrl ?? "",
            portalSmsContent: partner.portalSmsContent ?? "",
            portalSeminarSpeakers: [...(partner.portalSeminarSpeakers ?? [])],
            portalRepresentatives: [...(partner.portalRepresentatives ?? [])],
          },
          mutation
        );
        if (applied.conflict) {
          return { ok: false, status: 409, error: PORTAL_UPLOAD_CONFLICT_MESSAGE, partner };
        }
        partner = { ...partner, ...applied.columns };
        const saved = partner.portalDocuments?.find((doc) =>
          mutation.op === "upsert_document" ? doc.kind === mutation.document.kind : false
        );
        liveToken = saved?.storagePath ?? "";
        return { ok: true, partner, replacedDocument: applied.replacedDocument };
      }
    );
  });

  it("stores logo bytes, metadata, preview, download and completion", async () => {
    const result = await uploadAdminPartnerFile({
      partner,
      kind: "logo",
      fileName: "mark.png",
      mimeType: "image/png",
      body: PNG,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const doc = result.partner.portalDocuments?.find((row) => row.kind === "logo");
    expect(doc?.storagePath).toMatch(/^partners\/partner-001\/logo\/.+\.png$/);
    expect(doc?.storageBucket).toBe("partner-portal-assets");
    expect(doc?.fileName).toBe("mark.png");
    expect(doc?.mimeType).toBe("image/png");
    expect(doc?.fileSizeBytes).toBe(PNG.length);
    expect(uploads).toEqual([{ path: doc?.storagePath, bytes: PNG }]);
    expect(isBrowserPreviewableImage(doc?.fileName, doc?.mimeType)).toBe(true);
    const access = await resolvePortalDocumentAccessUrl(result.partner, "logo");
    expect(access).toEqual({ url: `https://storage.test/read/${doc?.storagePath}` });
    const status = getPartnerPortalUploadStatus(result.partner);
    expect(status.checklist.find((item) => item.key === "logo")?.complete).toBe(true);
  });

  it("replaces a write-up and keeps completion on the new object", async () => {
    const created = await uploadAdminPartnerFile({
      partner,
      kind: "souvenir_writeup",
      fileName: "page.pdf",
      mimeType: "application/pdf",
      body: PDF,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const firstPath = created.partner.portalDocuments?.find(
      (row) => row.kind === "souvenir_writeup"
    )?.storagePath;
    const replaced = await uploadAdminPartnerFile({
      partner: created.partner,
      kind: "souvenir_writeup",
      fileName: "page-v2.pdf",
      mimeType: "application/pdf",
      body: PDF,
    });
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;
    const doc = replaced.partner.portalDocuments?.find((row) => row.kind === "souvenir_writeup");
    expect(doc?.fileName).toBe("page-v2.pdf");
    expect(doc?.storagePath).not.toBe(firstPath);
    expect(doc?.storagePath).toMatch(/^partners\/partner-001\/souvenir_writeup\/.+\.pdf$/);
    expect(removed).toContain(firstPath);
    expect(
      getPartnerPortalUploadStatus(replaced.partner).checklist.find(
        (item) => item.key === "souvenir_writeup"
      )?.complete
    ).toBe(true);
  });

  it("drops the new advertisement file when replacement loses the compare token", async () => {
    const created = await uploadAdminPartnerFile({
      partner,
      kind: "ad_creative",
      fileName: "ad.png",
      mimeType: "image/png",
      body: PNG,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const kept = created.partner.portalDocuments?.find((row) => row.kind === "ad_creative");
    liveToken = "partners/partner-001/ad_creative/other-session.png";
    removed.length = 0;
    const failed = await uploadAdminPartnerFile({
      partner: created.partner,
      kind: "ad_creative",
      fileName: "ad-stale.png",
      mimeType: "image/png",
      body: PNG,
    });
    expect(failed.ok).toBe(false);
    if (failed.ok) return;
    expect(failed.status).toBe(409);
    expect(failed.error).toBe(PORTAL_UPLOAD_CONFLICT_MESSAGE);
    expect(removed).toHaveLength(1);
    expect(removed[0]).toMatch(/^partners\/partner-001\/ad_creative\/.+\.png$/);
    expect(removed[0]).not.toBe(kept?.storagePath);
    expect(created.partner.portalDocuments?.find((row) => row.kind === "ad_creative")?.storagePath).toBe(
      kept?.storagePath
    );
  });
});
