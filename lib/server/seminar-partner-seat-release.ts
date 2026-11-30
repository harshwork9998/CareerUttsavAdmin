import { occupiedSeatCount } from "@/lib/seminar-allocation";
import { removeSeminarSpeakerAtSlot } from "@/lib/partner-portal-submission-merge";
import { buildPartnerSeatBlocks } from "@/lib/seminar-partner-seats";
import type { Partner, PartnerSeminarSlotAssignment } from "@/types";

export function assignmentForPartnerSeminar(
  partner: Partner,
  eventId: string,
  seminarId: string
): PartnerSeminarSlotAssignment | undefined {
  return partner.seminarSlotAssignments?.find(
    (row) =>
      row.eventId === eventId && row.seminarId === seminarId && row.slots > 0
  );
}

export function partnerSeatIndexForSlot(
  partnerId: string,
  seatIndex: number,
  eventId: string,
  seminarId: string,
  panelistSlots: number,
  partners: readonly Partner[]
): number | null {
  const blocks = buildPartnerSeatBlocks(
    partners,
    eventId,
    seminarId,
    panelistSlots
  );
  const block = blocks.find((row) => row.seatIndex === seatIndex);
  if (!block || block.partner.id !== partnerId) return null;
  return block.speakerSlotIndex;
}

export function releasePartnerSeminarSeatFromAssignments(
  partner: Partner,
  eventId: string,
  seminarId: string
): Partner {
  const assignments = [...(partner.seminarSlotAssignments ?? [])];
  const idx = assignments.findIndex(
    (row) => row.eventId === eventId && row.seminarId === seminarId && row.slots > 0
  );
  if (idx < 0) return partner;

  const current = assignments[idx]!;
  const nextSlots = Math.max(0, occupiedSeatCount(current.slots) - 1);
  if (nextSlots <= 0) {
    assignments.splice(idx, 1);
  } else {
    assignments[idx] = { ...current, slots: nextSlots };
  }

  return {
    ...partner,
    seminarSlotAssignments: assignments,
    updatedAt: new Date().toISOString(),
  };
}

/** Release one partner block seat: decrement assignment and remove that portal speaker slot. */
export function releasePartnerBlockSeat(
  partner: Partner,
  eventId: string,
  seminarId: string,
  speakerSlotIndex: number
): Partner {
  const withAssignment = releasePartnerSeminarSeatFromAssignments(
    partner,
    eventId,
    seminarId
  );
  return {
    ...withAssignment,
    portalSeminarSpeakers: removeSeminarSpeakerAtSlot(
      withAssignment.portalSeminarSpeakers,
      eventId,
      seminarId,
      speakerSlotIndex
    ),
    updatedAt: new Date().toISOString(),
  };
}