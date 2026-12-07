import type { PartnerEventPartnership, PartnerStallAllocation } from "@/types";

import {
  defaultStallSizeOptionForPartnership,
  normalizeStallSizeOption,
  resolveStallFabrication,
  type StallFabricationSpec,
} from "@/lib/partner-stall-fabrication";

export class StallAllocationValidationError extends Error {
  readonly status = 400;

  constructor(message: string) {
    super(message);
    this.name = "StallAllocationValidationError";
  }
}

export class StallAllocationConflictError extends Error {
  readonly status = 409;

  constructor(message: string) {
    super(message);
    this.name = "StallAllocationConflictError";
  }
}

export function normalizeStallIdentifier(input: string): {
  display: string;
  key: string;
} {
  const collapsed = input.replace(/\s+/g, " ").trim();
  if (!collapsed) {
    throw new StallAllocationValidationError("Stall identifier cannot be empty.");
  }
  const key = collapsed
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\//g, "/");
  return { display: collapsed, key };
}

/** Parse comma-separated stall numbers; preserves display formatting per segment. */
export function parseCommaSeparatedStallIdentifiers(input: string): string[] {
  if (!input.trim()) return [];
  return input
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function stallAllocationId(
  partnerId: string,
  eventId: string,
  identifierKey: string
): string {
  return `stall:${partnerId}:${eventId}:${identifierKey}`;
}

export function validateAndNormalizeStallAllocations(input: {
  partnership: PartnerEventPartnership;
  rawIdentifiers?: string[];
  existing?: PartnerStallAllocation[];
}): PartnerStallAllocation[] {
  const { partnership } = input;
  const raw =
    input.rawIdentifiers ?? (input.existing ?? []).map((row) => row.identifier);
  if (raw.length === 0) return [];

  const seen = new Set<string>();
  const priorByKey = new Map(
    (input.existing ?? []).map((row) => [row.identifierKey, row] as const)
  );
  const defaultSize = defaultStallSizeOptionForPartnership(partnership);
  const rows: PartnerStallAllocation[] = [];

  raw.forEach((segment, index) => {
    const { display, key } = normalizeStallIdentifier(segment);
    if (seen.has(key)) {
      throw new StallAllocationValidationError(
        `Duplicate stall identifier "${display}" in this allocation.`
      );
    }
    seen.add(key);
    const prior = priorByKey.get(key);
    const override = normalizeStallSizeOption(prior?.stallSizeOption);
    if (prior?.stallSizeOption && !override) {
      throw new StallAllocationValidationError(
        `Invalid stall size override for ${display}.`
      );
    }
    const resolvedSize = override ?? defaultSize;
    if (!resolvedSize) {
      throw new StallAllocationValidationError(
        `Choose a package stall size before allocating stall ${display}.`
      );
    }
    rows.push({
      identifier: display,
      identifierKey: key,
      stallSizeOption: override ?? undefined,
      resolvedStallSizeOption: resolvedSize,
      sortOrder: index,
    });
  });

  return rows;
}

export type EnrichedStallAllocation = PartnerStallAllocation & {
  fabrication: StallFabricationSpec;
};

export function enrichStallAllocations(
  partnership: PartnerEventPartnership,
  allocations: PartnerStallAllocation[] | undefined
): EnrichedStallAllocation[] {
  return (allocations ?? []).flatMap((row) => {
    const fabrication = resolveStallFabrication({
      partnership,
      stallSizeOption: row.stallSizeOption ?? row.resolvedStallSizeOption,
    });
    if (!fabrication) return [];
    return [{ ...row, fabrication }];
  });
}

export function stallAllocationFingerprint(
  eventId: string,
  allocations: PartnerStallAllocation[]
): string {
  const normalized = [...allocations]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((row) =>
      [
        row.identifierKey,
        row.stallSizeOption ?? "",
        row.resolvedStallSizeOption ?? "",
      ].join(":")
    )
    .join("|");
  return `${eventId}::${normalized}`;
}

export function joinStallIdentifiersForInput(
  allocations: PartnerStallAllocation[] | undefined
): string {
  return (allocations ?? [])
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((row) => row.identifier)
    .join(", ");
}

export function stallAllocationsFromCommaInput(
  partnership: PartnerEventPartnership,
  commaInput: string
): PartnerStallAllocation[] {
  const ids = parseCommaSeparatedStallIdentifiers(commaInput);
  if (ids.length === 0) return [];
  return validateAndNormalizeStallAllocations({
    partnership,
    rawIdentifiers: ids,
    existing: partnership.stallAllocations,
  });
}

export function applyStallCommaInputToPartnership(
  partnership: PartnerEventPartnership,
  commaInput: string
): PartnerEventPartnership {
  if (!commaInput.trim()) {
    return { ...partnership, stallAllocations: undefined };
  }
  const allocations = stallAllocationsFromCommaInput(partnership, commaInput);
  return {
    ...partnership,
    stallAllocations: allocations.length > 0 ? allocations : undefined,
  };
}

/** Keep Admin-managed stall rows when a save omits stallAllocations on a partnership. */
export function preserveStallAllocationsOnPartnerships(
  existing: PartnerEventPartnership[] | undefined,
  next: PartnerEventPartnership[] | undefined
): PartnerEventPartnership[] | undefined {
  if (!next) return next;
  const priorByEvent = new Map(
    (existing ?? []).map((row) => [row.eventId, row] as const)
  );
  return next.map((partnership) => {
    if (partnership.stallAllocations !== undefined) return partnership;
    const prior = priorByEvent.get(partnership.eventId);
    if (!prior?.stallAllocations?.length) return partnership;
    return { ...partnership, stallAllocations: prior.stallAllocations };
  });
}