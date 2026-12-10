export type RegistrationAttributionSnapshot = {
  leadSource: string;
  leadSubSource: string;
  attributionTrackingCode: string;
};

export type LeadAttributionSnapshot = {
  trackingCode: string;
  leadSource: string;
  leadSubSource: string;
};

export function registrationAttributionFromResolved(
  resolved: LeadAttributionSnapshot
): RegistrationAttributionSnapshot {
  return {
    leadSource: resolved.leadSource,
    leadSubSource: resolved.leadSubSource,
    attributionTrackingCode: resolved.trackingCode,
  };
}

/** Trusted WhatsApp conversation fields — empty lead sub-source is allowed. */
export function registrationAttributionFromEstablishedRecord(record: {
  leadSource?: string | null;
  leadSubSource?: string | null;
  attributionTrackingCode?: string | null;
}): RegistrationAttributionSnapshot | null {
  const leadSource = record.leadSource?.trim() ?? "";
  const attributionTrackingCode = record.attributionTrackingCode?.trim() ?? "";
  if (!leadSource || !attributionTrackingCode) {
    return null;
  }
  return {
    leadSource,
    leadSubSource: record.leadSubSource ?? "",
    attributionTrackingCode,
  };
}