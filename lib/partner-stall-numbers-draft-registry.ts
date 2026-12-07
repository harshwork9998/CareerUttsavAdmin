import {
  applyStallCommaInputToPartnership,
  stallAllocationsFromCommaInput,
} from "@/lib/partner-stall-allocation";
import type { PartnerEventPartnership } from "@/types";

type DraftGetter = () => string;

const draftGetters = new Map<string, DraftGetter>();

export function registerStallNumberDraftGetter(
  eventId: string,
  getter: DraftGetter
): () => void {
  draftGetters.set(eventId, getter);
  return () => {
    const current = draftGetters.get(eventId);
    if (current === getter) draftGetters.delete(eventId);
  };
}

/** Apply in-progress stall number input before partner save validation/persist. */
export function applyAllStallNumberDrafts(
  partnerships: PartnerEventPartnership[]
): PartnerEventPartnership[] {
  return partnerships.map((partnership) => {
    const getter = draftGetters.get(partnership.eventId);
    if (!getter) return partnership;
    return applyStallCommaInputToPartnership(partnership, getter());
  });
}

export function peekStallNumberDraft(eventId: string): string | undefined {
  return draftGetters.get(eventId)?.();
}

export function resetStallNumberDraftRegistryForTests(): void {
  draftGetters.clear();
}

export { stallAllocationsFromCommaInput };