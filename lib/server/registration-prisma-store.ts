import { Prisma,
  RegistrationStatus as PrismaRegistrationStatus,
} from "@/lib/generated/prisma/client";
import { isFoodCouponQrPayload } from "@/lib/coupons/food-coupon";
import { prisma } from "@/lib/server/prisma";
import { isStudentRegistration } from "@/lib/registration-kinds";
import { categoryPhoneLast10 } from "@/lib/registration-category-duplicates";
import {
  duplicateResolutionToRegistration,
  normalizeRegistrationEmail,
  normalizeRegistrationPhone,
  resolveStudentRegistrationDuplicateResolution,
} from "@/lib/registration-duplicates";
import { seminarTitlesMatch } from "@/features/dashboard/seminars";
import { normalizeSeminarInterests } from "@/lib/registration-validation";
import type { CreateRegistrationInput } from "@/lib/registration-validation";
import {
  formatRegistrationNumber,
  registrationCounterPrefix,
} from "@/lib/server/registration-number-counter";
import {
  isPrismaUniqueConstraintError,
  mapApiStatusToPrisma,
  mapPrismaRegistrationToApi,
  mapPrismaRegistrationsToApi,
  studentNormalizedFields,
  type PrismaRegistrationRecord,
} from "@/lib/server/registration-prisma-map";
import type { RegistrationAttributionSnapshot } from "@/lib/lead-attribution/snapshot";
import type { RegistrationSource } from "@/lib/registration-source";
import { finalizeRegistrationAttemptsWithClient } from "@/lib/server/registration-attempt-store";
import type { RegistrationAttemptStep } from "@/lib/registration-attempt";
import {
  attendanceDateForStorage,
  istCalendarDate,
} from "@/lib/registration-attendance";
import { generateId } from "@/lib/utils";
import { checkRegistrationCategoryPhoneDuplicate } from "@/lib/server/registration-category-duplicate-store";
import { resetWhatsAppConversationsForDeletedRegistration } from "@/lib/server/whatsapp/whatsapp-conversation-store";
import type {
  Event,
  PartnerRegistrationEntry,
  Registration,
  RegistrationKind,
  SchoolRegistration,
  StudentAmbassadorRegistration,
  StudentRegistration,
} from "@/types";

const registrationInclude = {
  registrationSeminars: { orderBy: { id: "asc" as const } },
  attendances: { select: { attendanceDate: true } },
} satisfies Prisma.RegistrationInclude;

async function allocateRegistrationNumber(
  tx: Prisma.TransactionClient,
  prefix: string
): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ allocated_value: number }>>`
    UPDATE "registration_number_counters"
    SET "nextValue" = "nextValue" + 1, "updatedAt" = NOW()
    WHERE "prefix" = ${prefix}
    RETURNING ("nextValue" - 1) AS allocated_value
  `;

  const sequence = rows[0]?.allocated_value;
  if (sequence === undefined) {
    throw new Error(`Missing registration counter for prefix ${prefix}`);
  }

  return formatRegistrationNumber(prefix, sequence);
}

function resolveSeminarIdForInterestTitle(
  title: string,
  seminars: Array<{ id: string; title: string }>
): string | null {
  const trimmed = title.trim();
  if (!trimmed) return null;
  const exact = seminars.find((seminar) => seminar.title === trimmed);
  if (exact) return exact.id;
  const fuzzy = seminars.find((seminar) =>
    seminarTitlesMatch(seminar.title, trimmed)
  );
  return fuzzy?.id ?? null;
}

function seminarRowsForIds(
  registrationId: string,
  seminarIds: string[],
  seminars: Array<{ id: string; title: string; date?: string | null }>
): Prisma.RegistrationSeminarCreateManyInput[] {
  return seminarIds.map((seminarId, index) => {
    const seminar = seminars.find((row) => row.id === seminarId);
    if (!seminar) {
      throw new Error("ON_SPOT_SEMINAR");
    }
    return {
      id: `rsem-${registrationId}-${index + 1}`,
      registrationId,
      seminarId: seminar.id,
      seminarTitle: seminar.title,
    };
  });
}

function buildSeminarRows(
  registrationId: string,
  seminarInterests: string[] | undefined,
  seminars: Array<{ id: string; title: string }>
): Prisma.RegistrationSeminarCreateManyInput[] {
  if (!seminarInterests || seminarInterests.length === 0) {
    return [];
  }

  const canonicalTitles = normalizeSeminarInterests(seminarInterests);
  return canonicalTitles.map((canonicalTitle, index) => {
    const originalTitle =
      seminarInterests
        .map((title) => title.trim())
        .find(
          (title) =>
            title.length > 0 &&
            normalizeSeminarInterests([title])[0] === canonicalTitle
        ) ?? canonicalTitle;

    return {
      id: `rsem-${registrationId}-${index + 1}`,
      registrationId,
      seminarId: resolveSeminarIdForInterestTitle(originalTitle, seminars),
      seminarTitle: originalTitle,
    };
  });
}

function nullIfBlank(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed : null;
}

function buildCreateData(
  input: CreateRegistrationInput,
  event: Event,
  id: string,
  registrationNumber: string,
  now: Date,
  source: RegistrationSource,
  attribution?: RegistrationAttributionSnapshot | null,
  extras?: { blankOptionalsAsNull?: boolean; bulkImportId?: string | null }
): Prisma.RegistrationUncheckedCreateInput {
  const base = {
    id,
    registrationNumber,
    kind: input.kind,
    source,
    eventId: event.id,
    eventTitle: event.title,
    status: mapApiStatusToPrisma("Confirmed"),
    paymentStatus: "Waived" as const,
    amount: new Prisma.Decimal(0),
    registeredAt: now,
    updatedAt: now,
  };

  switch (input.kind) {
    case "student": {
      const normalized = studentNormalizedFields({
        email: input.email,
        phone: input.phone,
      });
      const blankOptionals = Boolean(extras?.blankOptionalsAsNull);
      return {
        ...base,
        studentName: input.studentName,
        email: blankOptionals ? nullIfBlank(input.email) : input.email,
        phone: input.phone,
        parentPhone: input.parentPhone ?? null,
        college: input.college,
        classLabel: input.classLabel,
        interestedStream: input.interestedStream,
        board: blankOptionals ? nullIfBlank(input.board) : input.board,
        gender: blankOptionals ? (input.gender ?? null) : input.gender,
        city: blankOptionals ? nullIfBlank(input.city) : input.city,
        ...(extras?.bulkImportId ? { bulkImportId: extras.bulkImportId } : {}),
        state: event.state?.trim() || "Karnataka",
        emailNormalized: normalized.emailNormalized,
        phoneLast10: normalized.phoneLast10,
        leadSource: attribution?.leadSource ?? null,
        leadSubSource: attribution?.leadSubSource ?? null,
        attributionTrackingCode: attribution?.attributionTrackingCode ?? null,
      };
    }
    case "school":
      return {
        ...base,
        schoolContactName: input.schoolContactName,
        schoolName: input.schoolName,
        schoolCity: input.schoolCity,
        schoolContactNumber: input.schoolContactNumber,
        schoolContactPhoneLast10: categoryPhoneLast10(
          "school",
          input.schoolContactNumber
        ),
        schoolContactEmail: input.schoolContactEmail,
      };
    case "partner_registration":
      return {
        ...base,
        partnerRegContactName: input.partnerRegContactName,
        partnerRegInstitutionName: input.partnerRegInstitutionName,
        partnerRegCity: input.partnerRegCity,
        partnerRegContactNumber: input.partnerRegContactNumber,
        partnerRegContactPhoneLast10: categoryPhoneLast10(
          "partner_registration",
          input.partnerRegContactNumber
        ),
        partnerRegContactEmail: input.partnerRegContactEmail,
      };
    case "student_ambassador":
      return {
        ...base,
        ambassadorName: input.ambassadorName,
        ambassadorClass: input.ambassadorClass,
        ambassadorSchoolCollege: input.ambassadorSchoolCollege,
        ambassadorAge: input.ambassadorAge,
        ambassadorPhone: input.ambassadorPhone,
        ambassadorPhoneLast10: categoryPhoneLast10(
          "student_ambassador",
          input.ambassadorPhone
        ),
        ambassadorEmail: input.ambassadorEmail,
      };
    default: {
      const exhaustive: never = input;
      return exhaustive;
    }
  }
}

export async function listPrismaRegistrations(): Promise<Registration[]> {
  const records = await prisma.registration.findMany({
    include: registrationInclude,
    orderBy: [{ registeredAt: "desc" }, { id: "desc" }],
  });
  return mapPrismaRegistrationsToApi(records);
}

export async function getPrismaRegistration(
  id: string
): Promise<Registration | null> {
  const record = await prisma.registration.findUnique({
    where: { id },
    include: registrationInclude,
  });
  return record ? mapPrismaRegistrationToApi(record) : null;
}

export async function getPrismaRegistrationByNumber(
  registrationNumber: string
): Promise<Registration | null> {
  const record = await prisma.registration.findUnique({
    where: { registrationNumber },
    include: registrationInclude,
  });
  return record ? mapPrismaRegistrationToApi(record) : null;
}

function isAttendanceUniqueConflict(error: unknown): boolean {
  if (isPrismaUniqueConstraintError(error)) return true;
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function findRegistrationForCheckIn(input: {
  registrationNumber?: string;
  registrationId?: string;
  qrPayload?: string;
}) {
  const number = input.registrationNumber?.trim();
  const id = input.registrationId?.trim();
  const qr = input.qrPayload?.trim();
  if (number) {
    return prisma.registration.findUnique({
      where: { registrationNumber: number },
      include: registrationInclude,
    });
  }
  if (id) {
    return prisma.registration.findUnique({
      where: { id },
      include: registrationInclude,
    });
  }
  if (!qr) return null;
  if (isFoodCouponQrPayload(qr)) return null;
  const byNumber = await prisma.registration.findUnique({
    where: { registrationNumber: qr },
    include: registrationInclude,
  });
  if (byNumber) return byNumber;
  return prisma.registration.findUnique({
    where: { id: qr },
    include: registrationInclude,
  });
}

export async function checkInPrismaRegistration(input: {
  eventId: string;
  registrationNumber?: string;
  registrationId?: string;
  qrPayload?: string;
  operatorId?: string | null;
  now?: Date;
}): Promise<
  | {
      outcome: "checked_in" | "already_checked_in";
      registration: Registration;
      attendanceDate: string;
      checkedInAt: string;
    }
  | { outcome: "not_found" }
  | { outcome: "event_mismatch"; registration: Registration }
> {
  const record = await findRegistrationForCheckIn(input);
  if (!record) {
    return { outcome: "not_found" };
  }

  const registration = mapPrismaRegistrationToApi(record);
  const eventId = input.eventId.trim();
  if (eventId && registration.eventId !== eventId) {
    return { outcome: "event_mismatch", registration };
  }

  const now = input.now ?? new Date();
  const attendanceDate = istCalendarDate(now);
  const storedDate = attendanceDateForStorage(attendanceDate);
  const attendanceKey = {
    registrationId_attendanceDate: {
      registrationId: record.id,
      attendanceDate: storedDate,
    },
  };

  const existingAttendance = await prisma.registrationAttendance.findUnique({
    where: attendanceKey,
  });
  if (existingAttendance) {
    return {
      outcome: "already_checked_in",
      registration,
      attendanceDate,
      checkedInAt: existingAttendance.checkedInAt.toISOString(),
    };
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.registrationAttendance.create({
        data: {
          id: generateId(),
          registrationId: record.id,
          attendanceDate: storedDate,
          checkedInAt: now,
          operatorId: input.operatorId ?? null,
        },
      });
      await tx.registration.update({
        where: { id: record.id },
        data: {
          status: PrismaRegistrationStatus.CheckedIn,
          updatedAt: now,
          ...(record.checkInTime ? {} : { checkInTime: now }),
        },
      });
    });
  } catch (error) {
    if (!isAttendanceUniqueConflict(error)) {
      throw error;
    }
    const raced = await prisma.registrationAttendance.findUnique({
      where: attendanceKey,
    });
    return {
      outcome: "already_checked_in",
      registration,
      attendanceDate,
      checkedInAt: (raced?.checkedInAt ?? now).toISOString(),
    };
  }

  const after = await prisma.registration.findUnique({
    where: { id: record.id },
    include: registrationInclude,
  });
  if (!after) {
    return { outcome: "not_found" };
  }
  return {
    outcome: "checked_in",
    registration: mapPrismaRegistrationToApi(after),
    attendanceDate,
    checkedInAt: now.toISOString(),
  };
}

function prismaStudentBaseWhere(input: {
  eventId?: string;
  excludeId?: string;
}): Prisma.RegistrationWhereInput {
  const eventId = input.eventId?.trim() ?? "";
  return {
    kind: "student",
    ...(eventId ? { eventId } : {}),
    ...(input.excludeId ? { NOT: { id: input.excludeId } } : {}),
  };
}

export async function findPrismaRegistrationByTrackingCode(input: {
  eventId: string;
  attributionTrackingCode: string;
}): Promise<Registration | null> {
  const code = input.attributionTrackingCode.trim();
  if (!code) return null;
  const record = await prisma.registration.findFirst({
    where: { eventId: input.eventId, attributionTrackingCode: code },
    include: registrationInclude,
  });
  return record ? mapPrismaRegistrationToApi(record) : null;
}

export async function findPrismaStudentByPhone(input: {
  eventId?: string;
  phone?: string;
  excludeId?: string;
}): Promise<Registration | null> {
  const phone = normalizeRegistrationPhone(input.phone);
  if (phone.length < 10) {
    return null;
  }

  const record = await prisma.registration.findFirst({
    where: {
      ...prismaStudentBaseWhere(input),
      phoneLast10: phone,
    },
    include: registrationInclude,
  });

  return record ? mapPrismaRegistrationToApi(record) : null;
}

export async function findPrismaStudentByEmail(input: {
  eventId?: string;
  email?: string;
  excludeId?: string;
}): Promise<Registration | null> {
  const email = normalizeRegistrationEmail(input.email);
  if (!email) {
    return null;
  }

  const record = await prisma.registration.findFirst({
    where: {
      ...prismaStudentBaseWhere(input),
      emailNormalized: email,
    },
    include: registrationInclude,
  });

  return record ? mapPrismaRegistrationToApi(record) : null;
}

export async function findPrismaStudentDuplicate(input: {
  eventId?: string;
  email?: string;
  phone?: string;
  excludeId?: string;
}): Promise<Registration | null> {
  const email = normalizeRegistrationEmail(input.email);
  const phone = normalizeRegistrationPhone(input.phone);

  if (!email && phone.length < 10) {
    return null;
  }

  const phoneMatch =
    phone.length >= 10 ? await findPrismaStudentByPhone(input) : null;
  const emailMatch = email ? await findPrismaStudentByEmail(input) : null;

  const phoneStudent =
    phoneMatch && isStudentRegistration(phoneMatch) ? phoneMatch : null;
  const emailStudent =
    emailMatch && isStudentRegistration(emailMatch) ? emailMatch : null;

  const resolution = resolveStudentRegistrationDuplicateResolution(
    phoneStudent,
    emailStudent
  );

  if (resolution.outcome === "conflict" && phoneStudent) {
    return phoneStudent;
  }

  return duplicateResolutionToRegistration(resolution);
}

export async function createPrismaRegistration(
  input: CreateRegistrationInput,
  event: Event,
  options?: {
    source?: RegistrationSource;
    attemptId?: string | null;
    attemptLastStep?: RegistrationAttemptStep;
    attribution?: RegistrationAttributionSnapshot | null;
    blankOptionalsAsNull?: boolean;
    bulkImportId?: string | null;
    /** On-spot selections. Titles are taken from these event seminars. */
    seminarIds?: string[];
    /** When set, attendance for this IST instant is written in the same transaction. */
    attendance?: { now: Date; operatorId: string | null; expectedDate: string };
  }
): Promise<Registration> {
  const now = new Date();
  const id = `reg-${generateId()}`;
  const prefix = registrationCounterPrefix(input.kind);

  const seminars = await prisma.seminar.findMany({
    where: { eventId: event.id },
    select: { id: true, title: true, date: true },
  });

  if (input.kind !== "student") {
    const phone =
      input.kind === "school"
        ? input.schoolContactNumber
        : input.kind === "partner_registration"
          ? input.partnerRegContactNumber
          : input.ambassadorPhone;
    const duplicateCategory = await checkRegistrationCategoryPhoneDuplicate({
      eventId: event.id,
      kind: input.kind,
      phone,
    });
    if (duplicateCategory.duplicate) {
      throw Object.assign(
        new Error(duplicateCategory.message ?? "Duplicate registration"),
        { status: 409, duplicate: true }
      );
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    if (options?.seminarIds && options.attendance) {
      const locked = await tx.seminar.findMany({
        where: { eventId: event.id, id: { in: options.seminarIds } },
        select: { id: true, date: true },
      });
      if (locked.length !== options.seminarIds.length) {
        throw new Error("ON_SPOT_SEMINAR");
      }
      if (locked.some((row) => row.date !== options.attendance?.expectedDate)) {
        throw new Error("ON_SPOT_SEMINAR_DATE");
      }
    }
    const registrationNumber = await allocateRegistrationNumber(tx, prefix);
    const seminarRows =
      input.kind === "student"
        ? options?.seminarIds
          ? seminarRowsForIds(id, options.seminarIds, seminars)
          : buildSeminarRows(id, input.seminarInterests, seminars)
        : [];

    const source = input.kind === "student" ? (options?.source ?? "UNKNOWN") : "UNKNOWN";
      const record = await tx.registration.create({
      data: buildCreateData(
        input,
        event,
        id,
        registrationNumber,
        now,
        source,
        input.kind === "student" ? options?.attribution ?? null : null,
        input.kind === "student"
          ? {
              blankOptionalsAsNull: options?.blankOptionalsAsNull,
              bulkImportId: options?.bulkImportId,
            }
          : undefined
      ),
      include: registrationInclude,
    });

    if (seminarRows.length > 0) {
      await tx.registrationSeminar.createMany({ data: seminarRows });
    }

    if (input.kind === "student") {
      await tx.event.update({
        where: { id: event.id },
        data: {
          registrationCount: { increment: 1 },
          updatedAt: now,
        },
      });
    }

    if (options?.attendance) {
      const attendanceNow = options.attendance.now;
      const attendanceDate = istCalendarDate(attendanceNow);
      if (attendanceDate !== options.attendance.expectedDate) {
        throw new Error("ON_SPOT_DATE_MISMATCH");
      }
      await tx.registrationAttendance.create({
        data: {
          id: generateId(),
          registrationId: id,
          attendanceDate: attendanceDateForStorage(attendanceDate),
          checkedInAt: attendanceNow,
          operatorId: options.attendance.operatorId,
        },
      });
      await tx.registration.update({
        where: { id },
        data: {
          status: PrismaRegistrationStatus.CheckedIn,
          checkInTime: attendanceNow,
          updatedAt: attendanceNow,
        },
      });
    }

    if (input.kind === "student") {
      await finalizeRegistrationAttemptsWithClient(tx, {
        attemptId: options?.attemptId,
        eventId: event.id,
        registrationId: id,
        phone: input.phone,
        email: input.email,
        lastStep: options?.attemptLastStep,
        seminarInterests: input.seminarInterests,
        completedAt: now,
      });
    }

    if (seminarRows.length > 0 || options?.attendance) {
      return tx.registration.findUniqueOrThrow({
        where: { id },
        include: registrationInclude,
      });
    }

    return record;
  });

  return mapPrismaRegistrationToApi(created);
}

export async function patchPrismaRegistration(
  id: string,
  patch: Partial<Registration>
): Promise<Registration | null> {
  const existing = await prisma.registration.findUnique({
    where: { id },
    include: registrationInclude,
  });
  if (!existing) return null;

  const now = new Date();
  const data: Prisma.RegistrationUpdateInput = {
    updatedAt: now,
  };

  if (patch.status) {
    data.status = mapApiStatusToPrisma(patch.status);
  }
  if (patch.paymentStatus) {
    data.paymentStatus = patch.paymentStatus;
  }
  if (patch.eventTitle !== undefined) {
    data.eventTitle = patch.eventTitle;
  }
  if (patch.amount !== undefined) {
    data.amount =
      patch.amount === null || patch.amount === undefined
        ? null
        : new Prisma.Decimal(patch.amount);
  }
  if (patch.checkInTime !== undefined) {
    data.checkInTime = patch.checkInTime ? new Date(patch.checkInTime) : null;
  }

  if (existing.kind === "student") {
    const studentPatch = patch as Partial<StudentRegistration>;
    const assignString = (
      field:
        | "studentName"
        | "email"
        | "phone"
        | "parentPhone"
        | "college"
        | "classLabel"
        | "interestedStream"
        | "board"
        | "city"
        | "state"
        | "course"
        | "year",
      value: string | undefined
    ) => {
      if (value !== undefined) {
        data[field] = value;
      }
    };

    assignString("studentName", studentPatch.studentName);
    assignString("email", studentPatch.email);
    assignString("phone", studentPatch.phone);
    assignString("parentPhone", studentPatch.parentPhone);
    assignString("college", studentPatch.college);
    assignString("classLabel", studentPatch.classLabel);
    assignString("interestedStream", studentPatch.interestedStream);
    assignString("board", studentPatch.board);
    assignString("city", studentPatch.city);
    assignString("state", studentPatch.state);
    assignString("course", studentPatch.course);
    assignString("year", studentPatch.year);

    if (studentPatch.gender !== undefined) {
      data.gender = studentPatch.gender;
    }

    if (
      studentPatch.email !== undefined ||
      studentPatch.phone !== undefined
    ) {
      const normalized = studentNormalizedFields({
        email: studentPatch.email ?? existing.email ?? undefined,
        phone: studentPatch.phone ?? existing.phone ?? undefined,
      });
      data.emailNormalized = normalized.emailNormalized;
      data.phoneLast10 = normalized.phoneLast10;
    }

    if (studentPatch.seminarInterests !== undefined) {
      const seminars = await prisma.seminar.findMany({
        where: { eventId: existing.eventId },
        select: { id: true, title: true },
      });
      const seminarRows = buildSeminarRows(
        id,
        studentPatch.seminarInterests,
        seminars
      );

      const updated = await prisma.$transaction(async (tx) => {
        await tx.registrationSeminar.deleteMany({ where: { registrationId: id } });
        if (seminarRows.length > 0) {
          await tx.registrationSeminar.createMany({ data: seminarRows });
        }
        return tx.registration.update({
          where: { id },
          data,
          include: registrationInclude,
        });
      });
      return mapPrismaRegistrationToApi(updated);
    }
  }

  if (existing.kind === "school") {
    const schoolPatch = patch as Partial<SchoolRegistration>;
    if (schoolPatch.schoolContactName !== undefined) {
      data.schoolContactName = schoolPatch.schoolContactName;
    }
    if (schoolPatch.schoolName !== undefined) {
      data.schoolName = schoolPatch.schoolName;
    }
    if (schoolPatch.schoolCity !== undefined) {
      data.schoolCity = schoolPatch.schoolCity;
    }
    if (schoolPatch.schoolContactNumber !== undefined) {
      data.schoolContactNumber = schoolPatch.schoolContactNumber;
      data.schoolContactPhoneLast10 = categoryPhoneLast10(
        "school",
        schoolPatch.schoolContactNumber
      );
    }
    if (schoolPatch.schoolContactEmail !== undefined) {
      data.schoolContactEmail = schoolPatch.schoolContactEmail;
    }
  }

  if (existing.kind === "partner_registration") {
    const partnerPatch = patch as Partial<PartnerRegistrationEntry>;
    if (partnerPatch.partnerRegContactName !== undefined) {
      data.partnerRegContactName = partnerPatch.partnerRegContactName;
    }
    if (partnerPatch.partnerRegInstitutionName !== undefined) {
      data.partnerRegInstitutionName = partnerPatch.partnerRegInstitutionName;
    }
    if (partnerPatch.partnerRegCity !== undefined) {
      data.partnerRegCity = partnerPatch.partnerRegCity;
    }
    if (partnerPatch.partnerRegContactNumber !== undefined) {
      data.partnerRegContactNumber = partnerPatch.partnerRegContactNumber;
      data.partnerRegContactPhoneLast10 = categoryPhoneLast10(
        "partner_registration",
        partnerPatch.partnerRegContactNumber
      );
    }
    if (partnerPatch.partnerRegContactEmail !== undefined) {
      data.partnerRegContactEmail = partnerPatch.partnerRegContactEmail;
    }
  }

  if (existing.kind === "student_ambassador") {
    const ambassadorPatch = patch as Partial<StudentAmbassadorRegistration>;
    if (ambassadorPatch.ambassadorName !== undefined) {
      data.ambassadorName = ambassadorPatch.ambassadorName;
    }
    if (ambassadorPatch.ambassadorClass !== undefined) {
      data.ambassadorClass = ambassadorPatch.ambassadorClass;
    }
    if (ambassadorPatch.ambassadorSchoolCollege !== undefined) {
      data.ambassadorSchoolCollege = ambassadorPatch.ambassadorSchoolCollege;
    }
    if (ambassadorPatch.ambassadorAge !== undefined) {
      data.ambassadorAge = ambassadorPatch.ambassadorAge;
    }
    if (ambassadorPatch.ambassadorPhone !== undefined) {
      data.ambassadorPhone = ambassadorPatch.ambassadorPhone;
      data.ambassadorPhoneLast10 = categoryPhoneLast10(
        "student_ambassador",
        ambassadorPatch.ambassadorPhone
      );
    }
    if (ambassadorPatch.ambassadorEmail !== undefined) {
      data.ambassadorEmail = ambassadorPatch.ambassadorEmail;
    }
  }

  const phoneToCheck =
    existing.kind === "school" && data.schoolContactNumber !== undefined
      ? String(data.schoolContactNumber)
      : existing.kind === "partner_registration" &&
          data.partnerRegContactNumber !== undefined
        ? String(data.partnerRegContactNumber)
        : existing.kind === "student_ambassador" &&
            data.ambassadorPhone !== undefined
          ? String(data.ambassadorPhone)
          : null;

  if (phoneToCheck && existing.kind !== "student") {
    const duplicateCategory = await checkRegistrationCategoryPhoneDuplicate({
      eventId: existing.eventId,
      kind: existing.kind as RegistrationKind,
      phone: phoneToCheck,
      excludeId: id,
    });
    if (duplicateCategory.duplicate) {
      throw Object.assign(
        new Error(duplicateCategory.message ?? "Duplicate registration"),
        { status: 409, duplicate: true }
      );
    }
  }

  try {
    const updated = await prisma.registration.update({
      where: { id },
      data,
      include: registrationInclude,
    });
    return mapPrismaRegistrationToApi(updated);
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      throw error;
    }
    throw error;
  }
}

export async function deletePrismaRegistration(
  id: string
): Promise<{ success: true; id: string; eventId: string } | null> {
  const existing = await prisma.registration.findUnique({
    where: { id },
    select: { id: true, eventId: true, kind: true },
  });
  if (!existing) return null;

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await resetWhatsAppConversationsForDeletedRegistration(id, tx);
    await tx.whatsAppPostRegistrationTrigger.updateMany({
      where: {
        registrationId: id,
        status: { in: ["PENDING", "CLAIMED"] },
      },
      data: {
        status: "CANCELLED",
        claimedAt: null,
        lastError: "registration_deleted",
      },
    });
    await tx.registration.delete({ where: { id } });
    const event = await tx.event.findUnique({
      where: { id: existing.eventId },
      select: { registrationCount: true },
    });
    if (event && existing.kind === "student") {
      await tx.event.update({
        where: { id: existing.eventId },
        data: {
          registrationCount: Math.max(0, event.registrationCount - 1),
          updatedAt: now,
        },
      });
    }
  });

  return { success: true, id, eventId: existing.eventId };
}

export { isPrismaUniqueConstraintError };
