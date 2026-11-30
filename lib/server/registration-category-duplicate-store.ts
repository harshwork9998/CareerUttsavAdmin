import { prisma } from "@/lib/server/prisma";
import {
  duplicateMessageForKind,
  registrationCategoryPhoneField,
} from "@/lib/registration-category-duplicates";
import { normalizeRegistrationPhone } from "@/lib/registration-duplicates";
import type { RegistrationKind } from "@/types";

export async function findPrismaRegistrationByCategoryPhone(input: {
  eventId: string;
  kind: RegistrationKind;
  phone?: string;
  excludeId?: string;
}): Promise<boolean> {
  const mapping = registrationCategoryPhoneField(input.kind);
  if (!mapping) return false;

  const phoneLast10 = normalizeRegistrationPhone(input.phone);
  if (phoneLast10.length < 10) return false;

  const fieldValue = phoneLast10;
  const whereBase = {
    eventId: input.eventId,
    kind: input.kind,
    ...(input.excludeId ? { NOT: { id: input.excludeId } } : {}),
  };

  switch (mapping.prismaField) {
    case "phoneLast10":
      return Boolean(
        await prisma.registration.findFirst({
          where: { ...whereBase, phoneLast10: fieldValue },
          select: { id: true },
        })
      );
    case "schoolContactPhoneLast10":
      return Boolean(
        await prisma.registration.findFirst({
          where: { ...whereBase, schoolContactPhoneLast10: fieldValue },
          select: { id: true },
        })
      );
    case "partnerRegContactPhoneLast10":
      return Boolean(
        await prisma.registration.findFirst({
          where: { ...whereBase, partnerRegContactPhoneLast10: fieldValue },
          select: { id: true },
        })
      );
    case "ambassadorPhoneLast10":
      return Boolean(
        await prisma.registration.findFirst({
          where: { ...whereBase, ambassadorPhoneLast10: fieldValue },
          select: { id: true },
        })
      );
    default:
      return false;
  }
}

export async function checkRegistrationCategoryPhoneDuplicate(input: {
  eventId: string;
  kind: RegistrationKind;
  phone?: string;
  excludeId?: string;
}): Promise<{ duplicate: boolean; message: string | null }> {
  if (input.kind === "student") {
    return { duplicate: false, message: null };
  }

  const message = duplicateMessageForKind(input.kind);
  if (!message) {
    return { duplicate: false, message: null };
  }

  const duplicate = await findPrismaRegistrationByCategoryPhone(input);
  return { duplicate, message: duplicate ? message : null };
}