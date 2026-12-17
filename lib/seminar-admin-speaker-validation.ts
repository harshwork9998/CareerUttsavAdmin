import { validateIndianMobileOnWrite, isValidIndianMobile } from "@/lib/indian-mobile";
import { validateLinkedInProfile } from "@/lib/partner-linkedin";
import type { SeminarSpeaker } from "@/types";

export const ADMIN_SPEAKER_NAME_REQUIRED = "Speaker name is required.";
export const ADMIN_SPEAKER_MOBILE_REQUIRED =
  "A valid 10-digit mobile number is required.";
export const ADMIN_SPEAKER_DESIGNATION_REQUIRED = "Designation is required.";
export const ADMIN_SPEAKER_INSTITUTION_REQUIRED = "Institution is required.";

function trim(value: string | undefined | null): string {
  return value?.trim() ?? "";
}

export function validateAdminSeminarSpeakerForSave(input: {
  speaker: SeminarSpeaker;
  previous?: SeminarSpeaker | null;
  partnerLinked: boolean;
}): { ok: true; speaker: SeminarSpeaker } | { ok: false; error: string } {
  const name = trim(input.speaker.name);
  if (name.length < 2) {
    return { ok: false, error: ADMIN_SPEAKER_NAME_REQUIRED };
  }

  const designation = trim(input.speaker.designation);
  if (!designation) {
    return { ok: false, error: ADMIN_SPEAKER_DESIGNATION_REQUIRED };
  }

  const organization = trim(input.speaker.organization);
  if (!input.partnerLinked && !organization) {
    return { ok: false, error: ADMIN_SPEAKER_INSTITUTION_REQUIRED };
  }
  if (input.partnerLinked && !organization) {
    return { ok: false, error: "Institution could not be resolved for this partner seat." };
  }

  const contact = trim(input.speaker.contact);
  const prevContact = trim(input.previous?.contact);
  if (!contact) {
    return { ok: false, error: ADMIN_SPEAKER_MOBILE_REQUIRED };
  }
  const mobile = validateIndianMobileOnWrite(contact, prevContact, {
    required: true,
    label: "Mobile number",
  });
  if (!mobile.ok) {
    return { ok: false, error: mobile.error };
  }
  if (!isValidIndianMobile(mobile.value)) {
    return { ok: false, error: ADMIN_SPEAKER_MOBILE_REQUIRED };
  }

  const linkedInRaw = trim(input.speaker.linkedinProfile);
  let linkedinProfile = "";
  if (linkedInRaw) {
    const linkedIn = validateLinkedInProfile(linkedInRaw);
    if (!linkedIn.ok) {
      return { ok: false, error: linkedIn.error };
    }
    linkedinProfile = linkedIn.value;
  }

  const introduction = trim(input.speaker.introduction);

  return {
    ok: true,
    speaker: {
      ...input.speaker,
      name,
      designation,
      organization: input.partnerLinked ? organization : organization,
      contact: mobile.value,
      linkedinProfile,
      introduction: introduction || undefined,
    },
  };
}

/** Why moderator Save stays disabled. Null means the mandatory fields are valid. */
export function moderatorSaveBlockReason(
  speaker: SeminarSpeaker,
  previous?: SeminarSpeaker | null
): string | null {
  const result = validateAdminSeminarSpeakerForSave({
    speaker,
    previous,
    partnerLinked: false,
  });
  return result.ok ? null : result.error;
}

/** Detail edits, including photograph uploads, must not replace the speaker id. */
export function speakerDetailPatch(
  patch: Partial<SeminarSpeaker>
): Omit<Partial<SeminarSpeaker>, "id"> {
  const { id: _ignoredSpeakerId, ...details } = patch;
  return details;
}