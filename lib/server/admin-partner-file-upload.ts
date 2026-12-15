import {
  findSubmittedPortalDocument,
  portalDocumentMatchToken,
} from "@/lib/partner-portal-document";
import { fileExtension, validateUploadFile } from "@/lib/partner-upload-policy";
import {
  buildAdCreativeObjectPath,
  commitPartnerAdCreativeUpload,
} from "@/lib/server/partner-portal-ad-creative";
import {
  commitPartnerPortalDocumentUpload,
  isPortalStorageDocumentKind,
} from "@/lib/server/partner-portal-document-upload";
import { assertPortalStorageConfigured } from "@/lib/server/partner-portal-storage";
import {
  buildPortalDocumentObjectPath,
  type PortalStorageDocumentKind,
} from "@/lib/server/partner-portal-storage-paths";
import type { Partner } from "@/types";

export type AdminPortalUploadKind = PortalStorageDocumentKind | "ad_creative";

function uploadKindPolicy(kind: AdminPortalUploadKind) {
  return kind === "ad_creative" ? ("ad_creative" as const) : ("default" as const);
}

export async function uploadAdminPartnerFile(input: {
  partner: Partner;
  kind: AdminPortalUploadKind;
  fileName: string;
  mimeType: string;
  body: Buffer;
}): Promise<
  | { ok: true; partner: Partner }
  | { ok: false; error: string; status: number }
> {
  const validationError = validateUploadFile({
    fileName: input.fileName,
    fileSizeBytes: input.body.byteLength,
    kind: uploadKindPolicy(input.kind),
    mimeType: input.mimeType,
  });
  if (validationError) {
    return { ok: false, error: validationError, status: 400 };
  }

  const configured = assertPortalStorageConfigured();
  if (!configured.ok) {
    return { ok: false, error: configured.error, status: 503 };
  }

  const path =
    input.kind === "ad_creative"
      ? buildAdCreativeObjectPath(input.partner.id, fileExtension(input.fileName))
      : buildPortalDocumentObjectPath(
          input.partner.id,
          input.kind,
          fileExtension(input.fileName)
        );

  const { error } = await configured.client.storage
    .from(configured.bucket)
    .upload(path, input.body, {
      contentType: input.mimeType.trim() || "application/octet-stream",
      upsert: false,
    });
  if (error) {
    return { ok: false, error: "Could not store the file.", status: 502 };
  }

  const prior = findSubmittedPortalDocument(input.partner.portalDocuments, input.kind);
  const ifMatchToken = portalDocumentMatchToken(prior);
  if (input.kind === "ad_creative") {
    return commitPartnerAdCreativeUpload({
      partner: input.partner,
      label: "Advertisement creative",
      fileName: input.fileName,
      mimeType: input.mimeType,
      fileSizeBytes: input.body.byteLength,
      storageBucket: configured.bucket,
      storagePath: path,
      ifMatchToken,
    });
  }
  if (!isPortalStorageDocumentKind(input.kind)) {
    return { ok: false, error: "Invalid kind", status: 400 };
  }
  return commitPartnerPortalDocumentUpload({
    partner: input.partner,
    kind: input.kind,
    label: "",
    fileName: input.fileName,
    mimeType: input.mimeType,
    fileSizeBytes: input.body.byteLength,
    storageBucket: configured.bucket,
    storagePath: path,
    ifMatchToken,
  });
}
