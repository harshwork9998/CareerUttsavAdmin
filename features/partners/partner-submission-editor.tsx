"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { INK, LINE, PAPER } from "@/features/dashboard/dashboard-ui";
import { constrainIndianMobileTyping } from "@/lib/indian-mobile";
import { resolveEventPartnerships } from "@/lib/partner-event-config";
import type { PortalSubmissionChecklistItem } from "@/lib/partner-portal-docs";
import { PORTAL_UPLOAD_ACCEPT } from "@/lib/partner-upload-policy";
import { REPRESENTATIVE_ROLE_OPTIONS } from "@/lib/representative-submission";
import type {
  Event,
  Partner,
  PartnerRepresentative,
  PartnerSeminarSpeakerDetail,
} from "@/types";

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error || "Could not save this submission.";
}

export function PartnerSubmissionEditor({
  partner,
  item,
  events,
}: {
  partner: Partner;
  item: PortalSubmissionChecklistItem;
  events: Event[];
}) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["partner-docs", partner.id] });
    await queryClient.invalidateQueries({ queryKey: ["partners"] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const saveJson = async (body: unknown) => {
    setPending(true);
    try {
      const response = await fetch(`/api/partners/${partner.id}/submissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        toast.error(await readError(response));
        return;
      }
      await refresh();
      toast.success("Saved");
    } finally {
      setPending(false);
    }
  };

  const uploadFile = async (kind: "logo" | "souvenir_writeup" | "ad_creative", file: File) => {
    setPending(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const path =
        kind === "ad_creative"
          ? `/api/partners/${partner.id}/ad-creative/upload`
          : `/api/partners/${partner.id}/portal-documents/${kind}/upload`;
      const response = await fetch(path, { method: "POST", body });
      if (!response.ok) {
        toast.error(await readError(response));
        return;
      }
      await refresh();
      toast.success(item.file ? "File replaced" : "File uploaded");
    } finally {
      setPending(false);
    }
  };

  if (item.kind === "logo" || (item.kind === "file" && item.key !== "speaker_details")) {
    const kind = item.key === "ad_creative" ? "ad_creative" : item.key === "logo" ? "logo" : "souvenir_writeup";
    return (
      <FileControl
        label={item.file ? "Replace file" : "Upload file"}
        pending={pending}
        onFile={(file) => void uploadFile(kind, file)}
      />
    );
  }

  if (item.kind === "text") {
    return (
      <TextControl
        label="Fascia name"
        value={partner.portalFasciaName ?? ""}
        pending={pending}
        onSave={(value) =>
          void saveJson({ op: "set_field", field: "portalFasciaName", value })
        }
      />
    );
  }

  if (item.kind === "url") {
    return (
      <TextControl
        label="Website link"
        value={partner.portalWebsiteUrl ?? ""}
        pending={pending}
        onSave={(value) =>
          void saveJson({ op: "set_field", field: "portalWebsiteUrl", value })
        }
      />
    );
  }

  if (item.kind === "textarea") {
    return (
      <TextControl
        label="SMS content"
        value={partner.portalSmsContent ?? ""}
        multiline
        pending={pending}
        onSave={(value) =>
          void saveJson({ op: "set_field", field: "portalSmsContent", value })
        }
      />
    );
  }

  if (item.kind === "representatives") {
    return (
      <RepresentativesControl
        partner={partner}
        events={events}
        pending={pending}
        onSave={(row) => void saveJson({ op: "upsert_representatives", row })}
      />
    );
  }

  if (item.kind === "speakers") {
    return (
      <SpeakersControl
        partner={partner}
        pending={pending}
        onSave={(row) => void saveJson({ op: "upsert_speakers", row })}
      />
    );
  }

  return null;
}

function FileControl({
  label,
  pending,
  onFile,
}: {
  label: string;
  pending: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <div className="px-5 pb-5">
      <div
        className="rounded-2xl border p-4"
        style={{ borderColor: LINE.subtle, background: PAPER.surface }}
      >
        <Label className="text-xs">{label}</Label>
        <Input
          className="mt-2"
          type="file"
          accept={PORTAL_UPLOAD_ACCEPT}
          disabled={pending}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) onFile(file);
          }}
        />
      </div>
    </div>
  );
}

function TextControl({
  label,
  value,
  multiline,
  pending,
  onSave,
}: {
  label: string;
  value: string;
  multiline?: boolean;
  pending: boolean;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <div className="px-5 pb-5">
      <div
        className="rounded-2xl border p-4"
        style={{ borderColor: LINE.subtle, background: PAPER.surface }}
      >
        <Label className="text-xs">{label}</Label>
        {multiline ? (
          <Textarea
            className="mt-2 min-h-[96px] text-sm"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        ) : (
          <Input
            className="mt-2 h-9 text-sm"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        )}
        <Button
          type="button"
          size="sm"
          className="mt-3"
          disabled={pending}
          onClick={() => onSave(draft.trim())}
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

function eventTitle(events: Event[], eventId: string): string {
  return events.find((event) => event.id === eventId)?.title?.trim() || eventId;
}

function RepresentativesControl({
  partner,
  events,
  pending,
  onSave,
}: {
  partner: Partner;
  events: Event[];
  pending: boolean;
  onSave: (row: {
    eventId: string;
    count: number;
    representatives: PartnerRepresentative[];
    updatedAt: string;
  }) => void;
}) {
  const packages = resolveEventPartnerships(partner).filter(
    (row) => (row.representativeSlotCount ?? 0) > 0
  );
  if (packages.length === 0) {
    return (
      <p className="px-5 pb-5 text-sm" style={{ color: INK.muted }}>
        This package has no representative allocation.
      </p>
    );
  }
  return (
    <div className="space-y-4 px-5 pb-5">
      {packages.map((pkg) => (
        <EventRepresentatives
          key={pkg.eventId}
          title={eventTitle(events, pkg.eventId)}
          allocation={pkg.representativeSlotCount ?? 0}
          saved={
            partner.portalRepresentatives?.find((row) => row.eventId === pkg.eventId)
              ?.representatives ?? []
          }
          pending={pending}
          onSave={(representatives) =>
            onSave({
              eventId: pkg.eventId,
              count: representatives.length,
              representatives,
              updatedAt: new Date().toISOString(),
            })
          }
        />
      ))}
    </div>
  );
}

function EventRepresentatives({
  title,
  allocation,
  saved,
  pending,
  onSave,
}: {
  title: string;
  allocation: number;
  saved: PartnerRepresentative[];
  pending: boolean;
  onSave: (rows: PartnerRepresentative[]) => void;
}) {
  const [rows, setRows] = useState<PartnerRepresentative[]>(
    saved.length > 0 ? saved : [{ name: "", designation: "", phone: "" }]
  );
  useEffect(() => {
    setRows(saved.length > 0 ? saved : [{ name: "", designation: "", phone: "" }]);
  }, [saved]);

  const patch = (index: number, next: Partial<PartnerRepresentative>) => {
    setRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...next } : row))
    );
  };

  return (
    <div
      className="rounded-2xl border p-4"
      style={{ borderColor: LINE.subtle, background: PAPER.surface }}
    >
      <p className="text-sm font-semibold" style={{ color: INK.primary }}>
        {title}
      </p>
      <p className="text-xs" style={{ color: INK.muted }}>
        {rows.filter((row) => row.name.trim()).length} / {allocation} representatives
      </p>
      <div className="mt-3 space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex flex-wrap items-end gap-2">
            <span className="w-5 pb-2 text-center text-xs font-semibold tabular-nums" style={{ color: INK.muted }}>
              {index + 1}
            </span>
            <label className="min-w-[9rem] flex-1 text-[11px] font-medium" style={{ color: INK.muted }}>
              Name
              <Input
                className="mt-1 h-9 text-sm"
                aria-label={`Representative ${index + 1} name`}
                placeholder="Name"
                value={row.name}
                onChange={(event) => patch(index, { name: event.target.value })}
              />
            </label>
            <label className="min-w-[13rem] flex-[1.4] text-[11px] font-medium" style={{ color: INK.muted }}>
              Designation
              <Select
                value={row.designation || undefined}
                onValueChange={(value) => patch(index, { designation: value })}
              >
                <SelectTrigger className="mt-1 h-9 w-full text-sm" aria-label={`Representative ${index + 1} designation`}>
                  <SelectValue placeholder="Role" />
                </SelectTrigger>
                <SelectContent>
                  {REPRESENTATIVE_ROLE_OPTIONS.map((role) => (
                    <SelectItem key={role} value={role}>
                      {role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="min-w-[9rem] flex-1 text-[11px] font-medium" style={{ color: INK.muted }}>
              Mobile
              <Input
                className="mt-1 h-9 text-sm"
                aria-label={`Representative ${index + 1} mobile`}
                inputMode="tel"
                placeholder="10-digit mobile"
                value={row.phone}
                onChange={(event) =>
                  patch(index, { phone: constrainIndianMobileTyping(event.target.value) })
                }
              />
            </label>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9 shrink-0"
              aria-label={`Remove representative ${index + 1}`}
              onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}
            >
              ×
            </Button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {rows.length < allocation ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setRows((current) => [...current, { name: "", designation: "", phone: "" }])
            }
          >
            Add representative
          </Button>
        ) : null}
        <Button type="button" size="sm" disabled={pending} onClick={() => onSave(rows)}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

function SpeakersControl({
  partner,
  pending,
  onSave,
}: {
  partner: Partner;
  pending: boolean;
  onSave: (row: {
    eventId: string;
    seminarId: string;
    speakers: PartnerSeminarSpeakerDetail[];
    updatedAt: string;
  }) => void;
}) {
  const assignments = (partner.seminarSlotAssignments ?? []).filter((row) => row.slots > 0);
  if (assignments.length === 0) {
    return (
      <p className="px-5 pb-5 text-sm" style={{ color: INK.muted }}>
        Allot a seminar seat before entering speaker details. Seats are assigned from the Seminars tab.
      </p>
    );
  }
  return (
    <div className="space-y-4 px-5 pb-5">
      {assignments.map((slot) => {
        const saved =
          partner.portalSeminarSpeakers?.find(
            (row) => row.eventId === slot.eventId && row.seminarId === slot.seminarId
          )?.speakers ?? [];
        return (
          <SeminarSpeakers
            key={`${slot.eventId}-${slot.seminarId}`}
            title={slot.seminarTitle?.trim() || slot.seminarId}
            slots={slot.slots}
            saved={saved}
            pending={pending}
            onSave={(speakers) =>
              onSave({
                eventId: slot.eventId,
                seminarId: slot.seminarId,
                speakers,
                updatedAt: new Date().toISOString(),
              })
            }
          />
        );
      })}
    </div>
  );
}

function SeminarSpeakers({
  title,
  slots,
  saved,
  pending,
  onSave,
}: {
  title: string;
  slots: number;
  saved: PartnerSeminarSpeakerDetail[];
  pending: boolean;
  onSave: (speakers: PartnerSeminarSpeakerDetail[]) => void;
}) {
  const blank = (): PartnerSeminarSpeakerDetail => ({ name: "" });
  const initial = Array.from({ length: slots }, (_, index) => saved[index] ?? blank());
  const [rows, setRows] = useState(initial);
  useEffect(() => {
    setRows(Array.from({ length: slots }, (_, index) => saved[index] ?? blank()));
  }, [saved, slots]);

  return (
    <div
      className="rounded-2xl border p-4"
      style={{ borderColor: LINE.subtle, background: PAPER.surface }}
    >
      <p className="text-sm font-semibold" style={{ color: INK.primary }}>
        {title}
      </p>
      <div className="mt-3 space-y-3">
        {rows.map((row, index) => (
          <div key={row.id ?? index} className="grid gap-2">
            <Input
              className="h-9 text-sm"
              placeholder="Name"
              value={row.name}
              onChange={(event) =>
                setRows((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, name: event.target.value } : item
                  )
                )
              }
            />
            <Input
              className="h-9 text-sm"
              placeholder="Designation"
              value={row.designation ?? ""}
              onChange={(event) =>
                setRows((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, designation: event.target.value }
                      : item
                  )
                )
              }
            />
            <Input
              className="h-9 text-sm"
              placeholder="10-digit mobile number"
              value={row.contact ?? ""}
              onChange={(event) =>
                setRows((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, contact: constrainIndianMobileTyping(event.target.value) }
                      : item
                  )
                )
              }
            />
          </div>
        ))}
      </div>
      <Button
        type="button"
        size="sm"
        className="mt-3"
        disabled={pending}
        onClick={() => onSave(rows.filter((row) => row.name.trim()))}
      >
        {pending ? "Saving…" : "Save"}
      </Button>
    </div>
  );
}
