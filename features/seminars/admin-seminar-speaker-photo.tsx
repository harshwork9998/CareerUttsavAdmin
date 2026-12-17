"use client";

import { useEffect, useRef, useState } from "react";

import { resolveAdminSeminarSpeakerPhotoHref } from "@/lib/admin-seminar-speaker-photo-view";
import { isStorageBackedSpeakerPhoto } from "@/lib/partner-portal-speaker";
import { PortalSpeakerPhoto } from "@/features/partners/portal-speaker-photo";
import { Button } from "@/components/ui/button";
import type { SeminarSpeaker } from "@/types";

function isAdminStoredSpeakerPhoto(speaker: SeminarSpeaker): boolean {
  return (
    isStorageBackedSpeakerPhoto(speaker) &&
    (speaker.photoStoragePath ?? "").trim().startsWith("seminar-speakers/")
  );
}

const CLEARED_PHOTO: Partial<SeminarSpeaker> = {
  photoUrl: "",
  photoStorageProvider: undefined,
  photoStorageBucket: "",
  photoStoragePath: "",
};

export function AdminSeminarSpeakerPhotoField({
  eventId,
  seminarId,
  partnerId,
  speaker,
  onChange,
  disabled,
}: {
  eventId: string;
  seminarId: string;
  partnerId?: string;
  speaker: SeminarSpeaker;
  onChange: (next: Partial<SeminarSpeaker>) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const linkedPartnerId = partnerId?.trim() || undefined;
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [remotePreview, setRemotePreview] = useState<string | null>(null);
  const adminStored = isAdminStoredSpeakerPhoto(speaker);
  const partnerStored =
    isStorageBackedSpeakerPhoto(speaker) && !adminStored && Boolean(linkedPartnerId);
  const legacyUrl = speaker.photoUrl?.trim() ?? "";
  const hasPhoto = Boolean(
    localPreview || remotePreview || partnerStored || adminStored || legacyUrl
  );

  useEffect(() => {
    setLocalPreview(null);
    setUploadError(null);
  }, [speaker.id]);

  useEffect(() => {
    if (localPreview || partnerStored) {
      setRemotePreview(null);
      return;
    }
    let cancelled = false;
    if (!isStorageBackedSpeakerPhoto(speaker)) {
      setRemotePreview(legacyUrl || null);
      return;
    }
    void resolveAdminSeminarSpeakerPhotoHref({ eventId, seminarId, speaker }).then((url) => {
      if (!cancelled) setRemotePreview(url);
    });
    return () => {
      cancelled = true;
    };
  }, [
    eventId,
    seminarId,
    speaker.id,
    speaker.photoStorageBucket,
    speaker.photoStoragePath,
    speaker.photoStorageProvider,
    localPreview,
    partnerStored,
    legacyUrl,
  ]);

  const handleFile = async (file: File | null) => {
    if (!file || disabled) return;
    setUploading(true);
    setUploadError(null);
    try {
      const form = new FormData();
      form.set("eventId", eventId);
      form.set("seminarId", seminarId);
      form.set("speakerId", speaker.id);
      form.set("file", file);
      const res = await fetch("/api/seminar-rosters/speaker-photo/upload", {
        method: "POST",
        body: form,
      });
      const payload = (await res.json().catch(() => null)) as
        | (Partial<SeminarSpeaker> & { error?: string; speakerId?: string })
        | null;
      if (!res.ok) {
        throw new Error(payload?.error ?? "Upload failed");
      }
      onChange({
        id: payload?.speakerId?.trim() || speaker.id,
        photoUrl: "",
        photoStorageProvider: "supabase",
        photoStorageBucket: payload?.photoStorageBucket,
        photoStoragePath: payload?.photoStoragePath,
      });
      setLocalPreview(URL.createObjectURL(file));
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex w-full flex-col gap-2">
      {localPreview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={localPreview}
          alt=""
          className="h-24 w-24 rounded-md object-cover"
        />
      ) : partnerStored && linkedPartnerId ? (
        <PortalSpeakerPhoto
          partnerId={linkedPartnerId}
          eventId={eventId}
          seminarId={seminarId}
          speaker={speaker}
          alt={speaker.name || "Speaker"}
          className="h-24 w-24 rounded-md object-cover"
        />
      ) : remotePreview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={remotePreview}
          alt=""
          className="h-24 w-24 rounded-md object-cover"
        />
      ) : (
        <div className="flex h-24 w-24 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
          No photo
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        aria-label="Speaker photograph file"
        disabled={disabled || uploading}
        onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
      />
      <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full sm:w-auto"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? "Uploading…" : hasPhoto ? "Replace photo" : "Upload photo"}
        </Button>
        {hasPhoto ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full sm:w-auto"
            disabled={disabled || uploading}
            onClick={() => {
              onChange(CLEARED_PHOTO);
              setLocalPreview(null);
              setRemotePreview(null);
              setUploadError(null);
            }}
          >
            Remove photo
          </Button>
        ) : null}
      </div>
      {uploadError ? <p className="text-xs text-destructive">{uploadError}</p> : null}
    </div>
  );
}
