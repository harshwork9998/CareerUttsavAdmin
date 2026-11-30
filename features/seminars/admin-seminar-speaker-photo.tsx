"use client";

import { useEffect, useRef, useState } from "react";

import { resolveAdminSeminarSpeakerPhotoHref } from "@/lib/admin-seminar-speaker-photo-view";
import { isStorageBackedSpeakerPhoto } from "@/lib/partner-portal-speaker";
import { PortalSpeakerPhoto } from "@/features/partners/portal-speaker-photo";
import { Button } from "@/components/ui/button";
import type { SeminarSpeaker } from "@/types";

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
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (partnerId) return;
    let cancelled = false;
    const legacy = speaker.photoUrl?.trim() ?? "";
    if (!isStorageBackedSpeakerPhoto(speaker)) {
      setPreview(legacy || null);
      return;
    }
    void resolveAdminSeminarSpeakerPhotoHref({ eventId, seminarId, speaker }).then((url) => {
      if (!cancelled) setPreview(url);
    });
    return () => {
      cancelled = true;
    };
  }, [eventId, seminarId, partnerId, speaker]);

  if (partnerId) {
    return (
      <PortalSpeakerPhoto
        partnerId={partnerId}
        eventId={eventId}
        seminarId={seminarId}
        speaker={speaker}
        alt={speaker.name || "Speaker"}
        className="h-24 w-24 rounded-md object-cover"
      />
    );
  }

  const handleFile = async (file: File | null) => {
    if (!file || disabled) return;
    setUploading(true);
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
      setPreview(URL.createObjectURL(file));
    } catch (error) {
      console.error(error);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="" className="h-24 w-24 rounded-md object-cover" />
      ) : (
        <div className="flex h-24 w-24 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
          No photo
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
      />
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? "Uploading…" : preview ? "Replace photo" : "Upload photo"}
        </Button>
        {preview ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || uploading}
            onClick={() => {
              onChange({
                photoUrl: undefined,
                photoStorageProvider: undefined,
                photoStorageBucket: undefined,
                photoStoragePath: undefined,
              });
              setPreview(null);
            }}
          >
            Remove photo
          </Button>
        ) : null}
      </div>
    </div>
  );
}