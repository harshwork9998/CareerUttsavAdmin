import {
  INDIAN_MOBILE_ERROR,
  isValidIndianMobile,
  normalizeIndianMobileInput,
} from "@/lib/indian-mobile";
import type { Spoc } from "@/types";

/** Sentinel value for inline SPOC creation in the partner journey dropdown. */
export const PARTNER_JOURNEY_NEW_SPOC = "__new__";

export function validateChapter1SpocFields(input: {
  spocChoice: string;
  spocs: Pick<Spoc, "id">[];
  managerName: string;
  spocOrganization: string;
  managerPhone: string;
  managerEmail: string;
  previousManagerPhone?: string;
}): Record<string, string> {
  const next: Record<string, string> = {};
  const {
    spocChoice,
    spocs,
    managerName,
    spocOrganization,
    managerPhone,
    managerEmail,
    previousManagerPhone = "",
  } = input;

  if (!spocChoice) {
    next.spoc = "Select a SPOC";
  } else if (spocChoice === PARTNER_JOURNEY_NEW_SPOC) {
    if (!managerName.trim()) next.mName = "Required";
    if (!spocOrganization.trim()) next.mOrg = "Required";
    if (!managerPhone.trim()) next.mPhone = "Required";
    else {
      const trimmed = managerPhone.trim();
      if (
        trimmed !== previousManagerPhone.trim() &&
        !isValidIndianMobile(trimmed)
      ) {
        next.mPhone = INDIAN_MOBILE_ERROR;
      }
    }
    if (!managerEmail.trim()) next.mEmail = "Required";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(managerEmail.trim())) {
      next.mEmail = "Enter a valid email";
    }
  } else if (!spocs.some((s) => s.id === spocChoice)) {
    next.spoc = "Select a SPOC";
  }

  return next;
}

export type SpocLinkSuccess = {
  ok: true;
  spocId?: string;
  organization: string;
  managerName: string;
  managerPhone: string;
  managerEmail: string;
  createdSpoc?: Spoc;
};

export type SpocLinkFailure = { ok: false; error: string };

export type SpocLinkResult = SpocLinkSuccess | SpocLinkFailure;

export async function linkRelationshipOwnerSpoc(
  input: {
    spocChoice: string;
    spocs: Spoc[];
    managerName: string;
    spocOrganization: string;
    managerPhone: string;
    managerEmail: string;
    requireComplete?: boolean;
  },
  deps: {
    createSpoc: (
      data: Pick<Spoc, "name" | "organization" | "phone" | "email">
    ) => Promise<Spoc>;
  }
): Promise<SpocLinkResult> {
  const name = input.managerName.trim();
  const organization = input.spocOrganization.trim();
  const phoneRaw = input.managerPhone.trim();
  const email = input.managerEmail.trim();
  const requireComplete = input.requireComplete ?? false;
  const { spocChoice, spocs } = input;

  if (
    spocChoice !== PARTNER_JOURNEY_NEW_SPOC &&
    spocs.some((s) => s.id === spocChoice)
  ) {
    const selected = spocs.find((s) => s.id === spocChoice)!;
    return {
      ok: true,
      spocId: selected.id,
      organization: selected.organization ?? "",
      managerName: selected.name,
      managerPhone: selected.phone,
      managerEmail: selected.email,
    };
  }

  const complete = Boolean(name && organization && phoneRaw && email);
  if (!complete) {
    if (requireComplete) {
      return {
        ok: false,
        error: "SPOC name, organization, phone, and email are required",
      };
    }
    return {
      ok: true,
      spocId: undefined,
      organization,
      managerName: name,
      managerPhone: phoneRaw,
      managerEmail: email,
    };
  }

  const phone = normalizeIndianMobileInput(phoneRaw);
  if (!phone) {
    return { ok: false, error: INDIAN_MOBILE_ERROR };
  }

  try {
    const saved = await deps.createSpoc({
      name,
      organization,
      phone,
      email,
    });
    return {
      ok: true,
      spocId: saved.id,
      organization: saved.organization,
      managerName: saved.name,
      managerPhone: saved.phone,
      managerEmail: saved.email,
      createdSpoc: saved,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not save SPOC",
    };
  }
}

export function mergeSpocIntoList(list: Spoc[], saved: Spoc): Spoc[] {
  const exists = list.some((s) => s.id === saved.id);
  const next = exists
    ? list.map((s) => (s.id === saved.id ? saved : s))
    : [saved, ...list];
  return next.sort((a, b) => a.name.localeCompare(b.name));
}