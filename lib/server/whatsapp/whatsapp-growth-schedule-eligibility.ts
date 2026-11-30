import { prisma } from "@/lib/server/prisma";

/**
 * Persists verified Meta acceptance of the registration entry-pass QR.
 * Recovery uses this timestamp — not COMPLETED status alone.
 */
export async function markPostRegistrationEntryPassDelivered(
  waId: string,
  deliveredAt: Date
): Promise<boolean> {
  const updated = await prisma.whatsAppRegistrationConversation.updateMany({
    where: {
      waId,
      postRegistrationEntryPassDeliveredAt: null,
    },
    data: {
      postRegistrationEntryPassDeliveredAt: deliveredAt,
    },
  });
  return updated.count > 0;
}

/**
 * Anchor a registration that does not yet have growth rows.
 * Replaces a stale entry-pass timestamp left on a reused WhatsApp thread.
 * Existing trigger rows keep the anchor already used to create them.
 */
export async function recordEntryPassAnchorForRegistration(input: {
  waId: string;
  registrationId: string;
  deliveredAt: Date;
}): Promise<Date> {
  const existingTriggers = await prisma.whatsAppPostRegistrationTrigger.count({
    where: { registrationId: input.registrationId },
  });
  if (existingTriggers > 0) {
    const row = await prisma.whatsAppRegistrationConversation.findUnique({
      where: { waId: input.waId },
      select: { postRegistrationEntryPassDeliveredAt: true },
    });
    return row?.postRegistrationEntryPassDeliveredAt ?? input.deliveredAt;
  }

  await prisma.whatsAppRegistrationConversation.updateMany({
    where: { waId: input.waId },
    data: { postRegistrationEntryPassDeliveredAt: input.deliveredAt },
  });
  return input.deliveredAt;
}