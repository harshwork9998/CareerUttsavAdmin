import {
  duplicateMessageForKind,
  registrationCategoryPhoneField,
} from "@/lib/registration-category-duplicates";
import { normalizeRegistrationPhone } from "@/lib/registration-duplicates";
import { prisma } from "@/lib/server/prisma";
import type { RegistrationKind } from "@/types";

function categoryPhoneWhere(
  kind: RegistrationKind,
  phoneLast10: string
): Record<string, string> {
  const mapping = registrationCategoryPhoneField(kind);
  if (!mapping) return {};
  switch (mapping.prismaField) {
    case "schoolContactPhoneLast10":
      return { schoolContactPhoneLast10: phoneLast10 };
    case "partnerRegContactPhoneLast10":
      return { partnerRegContactPhoneLast10: phoneLast10 };
    case "ambassadorPhoneLast10":
      return { ambassadorPhoneLast10: phoneLast10 };
    default:
      return { phoneLast10 };
  }
}

async function maxAllowedCategoryPhoneRows(input: {
  eventId: string;
  kind: RegistrationKind;
  phoneLast10: string;
}): Promise<number> {
  const row = await prisma.registrationCategoryPhoneDuplicateAllowance.findUnique({
    where: {
      eventId_kind_phoneLast10: {
        eventId: input.eventId,
        kind: input.kind,
        phoneLast10: input.phoneLast10,
      },
    },
    select: { maxRows: true },
  });
  return row?.maxRows ?? 1;
}

export async function countPrismaRegistrationsByCategoryPhone(input: {
  eventId: string;
  kind: RegistrationKind;
  phone?: string;
  excludeId?: string;
}): Promise<number> {
  const mapping = registrationCategoryPhoneField(input.kind);
  if (!mapping) return 0;

  const phoneLast10 = normalizeRegistrationPhone(input.phone);
  if (phoneLast10.length < 10) return 0;

  return prisma.registration.count({
    where: {
      eventId: input.eventId,
      kind: input.kind,
      ...categoryPhoneWhere(input.kind, phoneLast10),
      ...(input.excludeId ? { NOT: { id: input.excludeId } } : {}),
    },
  });
}

export async function findPrismaRegistrationByCategoryPhone(input: {
  eventId: string;
  kind: RegistrationKind;
  phone?: string;
  excludeId?: string;
}): Promise<boolean> {
  const phoneLast10 = normalizeRegistrationPhone(input.phone);
  if (phoneLast10.length < 10) return false;

  const maxRows = await maxAllowedCategoryPhoneRows({
    eventId: input.eventId,
    kind: input.kind,
    phoneLast10,
  });
  const count = await countPrismaRegistrationsByCategoryPhone(input);
  return count >= maxRows;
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