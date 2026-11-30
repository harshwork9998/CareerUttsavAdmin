export function speakerStageLabel(input: {
  name?: string | null;
  organization?: string | null;
  partnerReserveLabel?: string | null;
}): string {
  const name = input.name?.trim();
  const org = input.organization?.trim();
  if (name && org) return `${name} (${org})`;
  if (name) return name;
  if (org) return org;
  if (input.partnerReserveLabel?.trim()) return input.partnerReserveLabel.trim();
  return "";
}