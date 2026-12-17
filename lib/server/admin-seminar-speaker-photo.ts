import { randomUUID } from "node:crypto";

import { PORTAL_STORAGE_PROVIDER_SUPABASE } from "@/lib/partner-portal-document";
import {
  assertAdminSeminarSpeakerPhotoPath,
  assertPortalPathUsesBucket,
  buildAdminSeminarSpeakerPhotoObjectPath,
  sanitizePortalId,
} from "@/lib/server/partner-portal-storage-paths";
import {
  createPortalDocumentReadUrl,
  verifyPortalStorageObject,
} from "@/lib/server/partner-portal-storage";
import { fileExtension, validateUploadFile } from "@/lib/partner-upload-policy";

export async function uploadAdminSeminarSpeakerPhoto(input: {
  eventId: string;
  seminarId: string;
  speakerId?: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  body: Buffer;
}): Promise<
  | {
      ok: true;
      speakerId: string;
      storageBucket: string;
      storagePath: string;
      mimeType: string;
      fileSizeBytes: number;
      fileName: string;
    }
  | { ok: false; error: string; status: number }
> {
  const validationError = validateUploadFile({
    fileName: input.fileName,
    fileSizeBytes: input.fileSizeBytes,
    kind: "speaker_photo",
    mimeType: input.mimeType,
  });
  if (validationError) {
    return { ok: false, error: validationError, status: 400 };
  }

  const speakerId = adminSpeakerPhotoIdentity(input.speakerId);
  const path = buildAdminSeminarSpeakerPhotoObjectPath(
    input.eventId,
    input.seminarId,
    speakerId,
    fileExtension(input.fileName)
  );

  const { assertPortalStorageConfigured } = await import(
    "@/lib/server/partner-portal-storage"
  );
  const configured = assertPortalStorageConfigured();
  if (!configured.ok) {
    return { ok: false, error: configured.error, status: 503 };
  }
  const { client, bucket } = configured;

  const { error } = await client.storage.from(bucket).upload(path, input.body, {
    contentType: input.mimeType.trim() || "application/octet-stream",
    upsert: false,
  });
  if (error) {
    return {
      ok: false,
      error: "Could not store the speaker photograph.",
      status: 502,
    };
  }

  const verified = await verifyPortalStorageObject(bucket, path);
  if (!verified.ok) {
    return {
      ok: false,
      error: "Uploaded file could not be verified. Please try again.",
      status: verified.reason === "unconfigured" ? 503 : 502,
    };
  }

  return {
    ok: true,
    speakerId,
    storageBucket: bucket,
    storagePath: path,
    mimeType: input.mimeType.trim() || verified.info.mimeType,
    fileSizeBytes: verified.info.size,
    fileName: input.fileName,
  };
}

export async function verifyAdminSeminarSpeakerPhotoReference(input: {
  eventId: string;
  seminarId: string;
  speakerId: string;
  storageBucket: string;
  storagePath: string;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  if (!isSafeAdminSpeakerPhotoId(input.speakerId)) {
    return { ok: false, error: "Invalid speaker photograph.", status: 400 };
  }
  if (
    !assertAdminSeminarSpeakerPhotoPath(
      input.storagePath,
      input.eventId,
      input.seminarId,
      input.speakerId
    ) ||
    !assertPortalPathUsesBucket(input.storageBucket)
  ) {
    return { ok: false, error: "Invalid speaker photograph.", status: 403 };
  }
  const verified = await verifyPortalStorageObject(
    input.storageBucket,
    input.storagePath
  );
  if (!verified.ok) {
    return {
      ok: false,
      error: "Speaker photograph was not found.",
      status: 400,
    };
  }
  return { ok: true };
}

export async function resolveAdminSeminarSpeakerPhotoAccessUrl(input: {
  eventId: string;
  seminarId: string;
  speakerId: string;
  storageBucket: string;
  storagePath: string;
}): Promise<
  | { ok: true; url: string }
  | { ok: false; error: string; status: number }
> {
  const verified = await verifyAdminSeminarSpeakerPhotoReference(input);
  if (!verified.ok) return verified;
  const url = await createPortalDocumentReadUrl(
    input.storageBucket,
    input.storagePath
  );
  if (!url) {
    return { ok: false, error: "Could not open speaker photograph.", status: 502 };
  }
  return { ok: true, url };
}

export function newAdminSpeakerPhotoId(): string {
  return randomUUID();
}

/** Keep the roster speaker id. A missing or unsafe id gets a storage-only id. */
export function adminSpeakerPhotoIdentity(speakerId?: string): string {
  const requested = speakerId?.trim() ?? "";
  if (isSafeAdminSpeakerPhotoId(requested)) return requested;
  return randomUUID();
}

export function isSafeAdminSpeakerPhotoId(speakerId: string): boolean {
  const trimmed = speakerId.trim();
  return Boolean(trimmed) && !trimmed.includes("..") && sanitizePortalId(trimmed) === trimmed;
}