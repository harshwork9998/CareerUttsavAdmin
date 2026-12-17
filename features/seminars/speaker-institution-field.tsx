"use client";

import { useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INK, LINE, PAPER } from "@/features/dashboard/dashboard-ui";
import {
  listSpeakerInstitutionOptions,
  speakerInstitutionOptionLabel,
} from "@/lib/seminar-speaker-institutions";
import type { Partner } from "@/types";

export function SpeakerInstitutionField({
  partners,
  eventId,
  seminarId,
  panelistSlots,
  partnerId,
  organization,
  onChange,
}: {
  partners: readonly Partner[];
  eventId: string;
  seminarId: string;
  panelistSlots: number | null;
  partnerId: string;
  organization: string;
  onChange: (next: { partnerId: string; organization: string }) => void;
}) {
  const [query, setQuery] = useState("");
  const options = useMemo(() => {
    const listed = listSpeakerInstitutionOptions({
      partners,
      eventId,
      seminarId,
      panelistSlots,
      currentPartnerId: partnerId,
    });
    if (partnerId && !listed.some((option) => option.partnerId === partnerId)) {
      listed.unshift({
        partnerId,
        name: organization.trim() || "Current institution",
        remaining: 0,
      });
    }
    const needle = query.trim().toLowerCase();
    if (!needle) return listed;
    return listed.filter((option) => option.name.toLowerCase().includes(needle));
  }, [partners, eventId, seminarId, panelistSlots, partnerId, organization, query]);

  const selected = partnerId
    ? options.find((option) => option.partnerId === partnerId) ??
      listSpeakerInstitutionOptions({
        partners,
        eventId,
        seminarId,
        panelistSlots,
        currentPartnerId: partnerId,
      }).find((option) => option.partnerId === partnerId)
    : undefined;

  return (
    <div className="space-y-1">
      <Label className="text-xs">Institution</Label>
      <Input
        className="h-9 text-sm"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={
          selected
            ? speakerInstitutionOptionLabel(selected, partnerId)
            : partnerId
              ? organization || "Current institution"
              : "Search partner institutions"
        }
      />
      <div
        className="max-h-36 overflow-y-auto rounded-md border"
        style={{ borderColor: LINE.subtle, background: PAPER.surface }}
      >
        {options.map((option) => (
          <button
            key={option.partnerId}
            type="button"
            className="block w-full px-2 py-1.5 text-left text-sm hover:bg-black/[0.04]"
            style={{
              color: INK.primary,
              fontWeight: option.partnerId === partnerId ? 700 : 500,
            }}
            onClick={() => {
              setQuery("");
              onChange({ partnerId: option.partnerId, organization: option.name });
            }}
          >
            {speakerInstitutionOptionLabel(option, partnerId)}
          </button>
        ))}
        <button
          type="button"
          className="block w-full px-2 py-1.5 text-left text-sm hover:bg-black/[0.04]"
          style={{ color: INK.primary, fontWeight: partnerId ? 500 : 700 }}
          onClick={() => {
            setQuery("");
            onChange({ partnerId: "", organization: partnerId ? "" : organization });
          }}
        >
          Other / Non-partner speaker
        </button>
      </div>
      {partnerId ? null : (
        <Input
          className="h-9 text-sm"
          value={organization}
          onChange={(event) =>
            onChange({ partnerId: "", organization: event.target.value })
          }
          placeholder="University or organization"
        />
      )}
    </div>
  );
}
