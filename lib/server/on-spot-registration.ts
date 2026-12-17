import { CURRENT_EVENT_ID } from "@/lib/current-events";
import {
  ON_SPOT_LEAD_SOURCE,
  isOnSpotOperationId,
  onSpotEventDates,
  seminarsForOnSpotDate,
  type OnSpotSeminar,
} from "@/lib/on-spot/validation";
import { STUDENT_REGISTRATION_CONFLICT_MESSAGE } from "@/lib/registration-duplicates";
import { normalizeRegistrationPhone } from "@/lib/registration-duplicates";
import { istCalendarDate } from "@/lib/registration-attendance";
import { isStudentRegistration } from "@/lib/registration-kinds";
import { createStudentRegistration } from "@/lib/server/registration-service";
import {
  findPrismaRegistrationByTrackingCode,
  findPrismaStudentByEmail,
  findPrismaStudentByPhone,
} from "@/lib/server/registration-prisma-store";
import { isPrismaRegistrationPersistence } from "@/lib/server/registration-persistence-mode";
import { prisma } from "@/lib/server/prisma";
import { resolveStudentRegistrationDuplicateResolution } from "@/lib/registration-duplicates";
import type { Registration, StudentRegistration } from "@/types";

export type OnSpotRegisterInput = {
  eventId?: string;
  operationId?: string;
  studentName?: string;
  email?: string;
  phone?: string;
  college?: string;
  classLabel?: string;
  interestedStream?: string;
  board?: string;
  gender?: string;
  city?: string;
  parentPhone?: string;
  seminarIds?: string[];
  selectedDate?: string;
  sendConfirmationEmail?: boolean;
  now?: Date;
  operatorId: string | null;
};

export type OnSpotRegisterResult =
  | {
      ok: true;
      replay: boolean;
      registration: Registration;
    }
  | {
      ok: false;
      status: number;
      body: Record<string, unknown>;
    };

function studentView(registration: StudentRegistration) {
  return {
    id: registration.id,
    studentName: registration.studentName,
    registrationNumber: registration.registrationNumber,
    college: registration.college,
    phone: registration.phone,
    email: registration.email,
    status: registration.status,
    attendanceDates: registration.attendanceDates ?? [],
    seminarInterests: registration.seminarInterests ?? [],
  };
}

function isReplay(registration: Registration, phone: string): boolean {
  return (
    isStudentRegistration(registration) &&
    registration.leadSource === ON_SPOT_LEAD_SOURCE &&
    normalizeRegistrationPhone(registration.phone) === normalizeRegistrationPhone(phone)
  );
}

export async function loadOnSpotSeminars(eventId: string): Promise<OnSpotSeminar[]> {
  if (!isPrismaRegistrationPersistence()) return [];
  const rows = await prisma.seminar.findMany({
    where: { eventId },
    select: {
      id: true,
      eventId: true,
      title: true,
      date: true,
      startTime: true,
      endTime: true,
      hall: true,
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }, { title: "asc" }],
  });
  return rows;
}

export async function onSpotContext(eventId: string, now = new Date()) {
  const seminars = await loadOnSpotSeminars(eventId);
  const dates = onSpotEventDates(seminars);
  const today = istCalendarDate(now);
  const selectedDate = dates.includes(today) ? today : dates[0] ?? null;
  return {
    eventId,
    dates,
    today,
    selectedDate,
    registrationOpen: Boolean(selectedDate && selectedDate === today),
    seminars: selectedDate ? seminarsForOnSpotDate(seminars, eventId, selectedDate) : [],
    seminarsByDate: Object.fromEntries(
      dates.map((date) => [date, seminarsForOnSpotDate(seminars, eventId, date)])
    ),
  };
}

export async function registerOnSpotStudent(
  input: OnSpotRegisterInput
): Promise<OnSpotRegisterResult> {
  if (!isPrismaRegistrationPersistence()) {
    return {
      ok: false,
      status: 503,
      body: { error: "On-spot registration is unavailable in this environment." },
    };
  }
  const operationId = input.operationId?.trim() ?? "";
  if (!isOnSpotOperationId(operationId)) {
    return {
      ok: false,
      status: 400,
      body: { error: "A registration attempt id is required.", code: "operation_id" },
    };
  }
  const eventId = input.eventId?.trim() || CURRENT_EVENT_ID;
  const phone = input.phone ?? "";
  const existingOperation = await findPrismaRegistrationByTrackingCode({
    eventId,
    attributionTrackingCode: operationId,
  });
  if (existingOperation) {
    if (!isReplay(existingOperation, phone)) {
      return {
        ok: false,
        status: 409,
        body: {
          error: "This registration attempt was already used.",
          code: "operation_conflict",
        },
      };
    }
    return { ok: true, replay: true, registration: existingOperation };
  }

  const email = input.email?.trim() ?? "";
  const phoneMatch = await findPrismaStudentByPhone({ eventId, phone });
  const emailMatch = email ? await findPrismaStudentByEmail({ eventId, email }) : null;
  const phoneStudent = phoneMatch && isStudentRegistration(phoneMatch) ? phoneMatch : null;
  const emailStudent = emailMatch && isStudentRegistration(emailMatch) ? emailMatch : null;
  const resolution = resolveStudentRegistrationDuplicateResolution(phoneStudent, emailStudent);
  if (resolution.outcome === "conflict") {
    return {
      ok: false,
      status: 409,
      body: { error: STUDENT_REGISTRATION_CONFLICT_MESSAGE, code: "identity_conflict" },
    };
  }
  if (resolution.outcome === "phone" || resolution.outcome === "both" || resolution.outcome === "email") {
    const registration = resolution.registration;
    return {
      ok: false,
      status: 409,
      body: {
        error: "Student Already Registered",
        code: "already_registered",
        registration: studentView(registration),
      },
    };
  }

  const created = await createStudentRegistration(
    {
      kind: "student",
      eventId,
      studentName: input.studentName,
      email: input.email,
      phone: input.phone,
      college: input.college,
      classLabel: input.classLabel,
      interestedStream: input.interestedStream,
      board: input.board,
      gender: input.gender as CreateGender,
      city: input.city,
      parentPhone: input.parentPhone,
    },
    {
      isAdminRequest: true,
      onSpot: {
        operationId,
        seminarIds: input.seminarIds ?? [],
        expectedDate: input.selectedDate?.trim() ?? "",
        now: input.now ?? new Date(),
        operatorId: input.operatorId,
        sendConfirmationEmail: input.sendConfirmationEmail === true,
      },
    }
  );
  if (!created.ok) {
    if (created.error.body.duplicate === true) {
      const replay = await findPrismaRegistrationByTrackingCode({
        eventId,
        attributionTrackingCode: operationId,
      });
      if (replay && isReplay(replay, phone)) {
        return { ok: true, replay: true, registration: replay };
      }
      const raced = await findPrismaStudentByPhone({ eventId, phone });
      if (raced && isStudentRegistration(raced)) {
        return {
          ok: false,
          status: 409,
          body: {
            error: "Student Already Registered",
            code: "already_registered",
            registration: studentView(raced),
          },
        };
      }
    }
    return { ok: false, status: created.error.status, body: created.error.body };
  }
  return { ok: true, replay: false, registration: created.registration };
}

type CreateGender = "Male" | "Female" | "Other";
