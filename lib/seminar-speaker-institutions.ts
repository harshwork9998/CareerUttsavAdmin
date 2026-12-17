import {
  occupancyBySeminar,
  seminarSelectionSummary,
} from "@/lib/seminar-allocation";
import { isSeminarAvailableForPartnerAllocation } from "@/lib/seminar-schedule";
import type { Partner } from "@/types";

export type SpeakerInstitutionOption = {
  partnerId: string;
  name: string;
  /** Seminar topics this partner can still select for the event. */
  remaining: number;
};

function partnershipForEvent(partner: Partner, eventId: string) {
  return (partner.eventPartnerships ?? []).find((row) => row.eventId === eventId);
}

function holdsSeminar(partner: Partner, eventId: string, seminarId: string): boolean {
  return (partner.seminarSlotAssignments ?? []).some(
    (row) => row.eventId === eventId && row.seminarId === seminarId && row.slots > 0
  );
}

/**
 * Confirmed partners for this event who can still take the selected seminar.
 * The speaker's current institution stays in the list when its allocation is already used.
 */
export function listSpeakerInstitutionOptions(input: {
  partners: readonly Partner[];
  eventId: string;
  seminarId: string;
  panelistSlots: number | null;
  currentPartnerId?: string | null;
}): SpeakerInstitutionOption[] {
  const currentId = input.currentPartnerId?.trim() ?? "";
  const seminarOpen = isSeminarAvailableForPartnerAllocation(input.panelistSlots);
  const options: SpeakerInstitutionOption[] = [];

  for (const partner of input.partners) {
    const partnership = partnershipForEvent(partner, input.eventId);
    if (!partnership) continue;
    const summary = seminarSelectionSummary({
      seminarSlotCount: partnership.seminarSlotCount,
      assignments: partner.seminarSlotAssignments,
      eventId: input.eventId,
    });
    const retained = Boolean(currentId) && partner.id === currentId;
    if (!retained) {
      if (partner.stage !== "Confirmed") continue;
      if (summary.remaining < 1) continue;
      if (holdsSeminar(partner, input.eventId, input.seminarId)) continue;
      if (!seminarOpen) continue;
      const usedByOthers = occupancyBySeminar(input.partners, partner.id).get(
        input.seminarId
      ) ?? 0;
      if (usedByOthers + 1 > input.panelistSlots!) continue;
    }
    options.push({
      partnerId: partner.id,
      name: partner.name?.trim() || partner.id,
      remaining: summary.remaining,
    });
  }

  options.sort((left, right) => left.name.localeCompare(right.name));
  return options;
}

export function speakerInstitutionOptionLabel(
  option: SpeakerInstitutionOption,
  currentPartnerId: string
): string {
  if (currentPartnerId && option.partnerId === currentPartnerId) {
    return `${option.name} — Current assignment`;
  }
  return `${option.name} · ${option.remaining} left`;
}
