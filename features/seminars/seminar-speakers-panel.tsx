"use client";

import type { ReactNode } from "react";
import { ChevronDown, User } from "lucide-react";

import { BRASS, INK, LINE, PAPER, TEAL } from "@/features/dashboard/dashboard-ui";
import { PortalSpeakerPhoto } from "@/features/partners/portal-speaker-photo";
import { isStorageBackedSpeakerPhoto } from "@/lib/partner-portal-speaker";
import {
  blockedPartnerForSeat,
  type PartnerSeatBlock,
} from "@/lib/seminar-partner-seats";
import type { SeatDisplayMeta } from "@/lib/seminar-partner-seats";
import { speakerStageLabel } from "@/lib/seminar-display";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { SeminarSpeaker } from "@/types";

function SpeakerMiniCard({
  title,
  subtitle,
  roleLabel,
  photo,
  placeholder,
  selected,
  onClick,
}: {
  title: string;
  subtitle?: string;
  roleLabel: string;
  photo?: ReactNode;
  placeholder?: boolean;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors",
        selected && "ring-2 ring-offset-1 ring-teal-800"
      )}
      style={{
        borderColor: LINE.subtle,
        background: placeholder ? "#FFF8ED" : PAPER.muted,
      }}
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full"
        style={{
          background: placeholder ? "#FFF8ED" : TEAL[100],
          border: `1px solid ${placeholder ? BRASS[500] : TEAL[500]}`,
          color: placeholder ? BRASS[700] : TEAL[700],
        }}
      >
        {photo ?? <User className="h-4 w-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className="block truncate text-xs font-semibold"
          style={{ color: INK.primary }}
        >
          {title}
        </span>
        {subtitle ? (
          <span
            className="mt-0.5 block truncate text-[10px] font-medium"
            style={{ color: INK.muted }}
          >
            {subtitle}
          </span>
        ) : null}
        <span
          className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wide"
          style={{ color: INK.muted }}
        >
          {roleLabel}
        </span>
      </span>
    </button>
  );
}

export function SeminarSpeakersPanel({
  eventId,
  seminarId,
  moderator,
  panelistSeats,
  totalSlots,
  partnerBlocks,
  seatMeta,
  topicBrief,
  notes,
  selectedSpeakerId,
  onTopicBriefChange,
  onNotesChange,
  onSelectModerator,
  onSelectPanelistSeat,
}: {
  eventId: string;
  seminarId: string;
  moderator: SeminarSpeaker | null;
  panelistSeats: (SeminarSpeaker | null)[];
  totalSlots: number;
  partnerBlocks: PartnerSeatBlock[];
  seatMeta: SeatDisplayMeta[];
  topicBrief: string;
  notes: string;
  selectedSpeakerId: string | null;
  onTopicBriefChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onSelectModerator: () => void;
  onSelectPanelistSeat: (seatIndex: number, speaker: SeminarSpeaker | null) => void;
}) {
  const slots = Math.max(totalSlots, 0);

  return (
    <div
      className="rounded-[24px] border p-4"
      style={{
        borderColor: LINE.subtle,
        background: PAPER.surface,
      }}
    >
      <p
        className="text-[11px] font-semibold tracking-[0.14em] uppercase"
        style={{ color: INK.muted }}
      >
        Speakers
      </p>
      <div className="mt-3 space-y-2">
        {moderator ? (
          <SpeakerMiniCard
            title={
              speakerStageLabel({
                name: moderator.name,
                organization: moderator.organization,
              }) || "Moderator"
            }
            subtitle={moderator.designation?.trim() || moderator.organization}
            roleLabel="Moderator"
            selected={selectedSpeakerId === moderator.id}
            onClick={onSelectModerator}
            photo={
              moderator.photoUrl || isStorageBackedSpeakerPhoto(moderator) ? (
                <PortalSpeakerPhoto
                  partnerId={moderator.partnerId}
                  eventId={eventId}
                  seminarId={seminarId}
                  speaker={moderator}
                  alt={moderator.name || "Moderator"}
                  className="h-full w-full object-cover"
                />
              ) : undefined
            }
          />
        ) : (
          <SpeakerMiniCard
            title="Add moderator"
            roleLabel="Moderator"
            placeholder
            selected={false}
            onClick={onSelectModerator}
          />
        )}

        {Array.from({ length: slots }, (_, seatIndex) => {
          const speaker = panelistSeats[seatIndex] ?? null;
          const block = blockedPartnerForSeat(partnerBlocks, seatIndex);
          const meta = seatMeta[seatIndex];
          const awaiting = Boolean(meta?.awaitingSpeaker && block);
          const hasName = Boolean(speaker?.name?.trim());

          if (!speaker && !block) {
            return (
              <SpeakerMiniCard
                key={`seat-${seatIndex}`}
                title={`Panelist seat ${seatIndex + 1}`}
                subtitle="Available"
                roleLabel="Panelist"
                placeholder
                selected={false}
                onClick={() => onSelectPanelistSeat(seatIndex, null)}
              />
            );
          }

          if (awaiting || (!hasName && block)) {
            return (
              <SpeakerMiniCard
                key={`seat-${seatIndex}`}
                title={block?.partner.name ?? `Seat ${seatIndex + 1}`}
                subtitle="Awaiting speaker details"
                roleLabel="Panelist · Reserved"
                placeholder
                selected={speaker?.id === selectedSpeakerId}
                onClick={() => onSelectPanelistSeat(seatIndex, speaker)}
              />
            );
          }

          return (
            <SpeakerMiniCard
              key={speaker?.id ?? `seat-${seatIndex}`}
              title={
                speakerStageLabel({
                  name: speaker?.name,
                  organization: speaker?.organization,
                }) || `Panelist ${seatIndex + 1}`
              }
              subtitle={
                speaker?.designation?.trim() || speaker?.organization || undefined
              }
              roleLabel="Panelist"
              selected={speaker?.id === selectedSpeakerId}
              onClick={() => onSelectPanelistSeat(seatIndex, speaker)}
              photo={
                speaker &&
                (speaker.photoUrl || isStorageBackedSpeakerPhoto(speaker)) ? (
                  <PortalSpeakerPhoto
                    partnerId={speaker.partnerId ?? block?.partner.id}
                    eventId={eventId}
                    seminarId={seminarId}
                    speaker={speaker}
                    alt={speaker.name || "Panelist"}
                    className="h-full w-full object-cover"
                  />
                ) : undefined
              }
            />
          );
        })}
      </div>

      <details className="group mt-4 border-t pt-3" style={{ borderColor: LINE.subtle }}>
        <summary
          className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold"
          style={{ color: INK.secondary }}
        >
          <span>Topic brief &amp; internal notes</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Topic brief</Label>
            <Textarea
              rows={3}
              className="text-sm"
              value={topicBrief ?? ""}
              onChange={(e) => onTopicBriefChange(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Internal notes</Label>
            <Textarea
              rows={2}
              className="text-sm"
              value={notes ?? ""}
              onChange={(e) => onNotesChange(e.target.value)}
            />
          </div>
        </div>
      </details>
    </div>
  );
}