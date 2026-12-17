import { evaluateBulkStudentRow } from "@/lib/bulk-registration/evaluate-row";
import { sendStudentWelcomeEmail } from "@/lib/server/student-registration-email";
import { resolveRegistration } from "@/lib/enrich-registration";
import { consumePhoneVerification } from "@/lib/otp";
import { isStudentRegistration } from "@/lib/registration-kinds";
import {
  DUPLICATE_STUDENT_REGISTRATION_MESSAGE,
  findStudentRegistrationByEmail,
  findStudentRegistrationByPhone,
  findStudentRegistrationDuplicate,
  resolveStudentRegistrationDuplicateResolution,
  type StudentRegistrationDuplicateResolution,
} from "@/lib/registration-duplicates";
import {
  buildRegistrationFromInput,
  validateRegistrationCreate,
  type CreateRegistrationInput,
  type CreateStudentRegistrationInput,
} from "@/lib/registration-validation";
import { listEventsForApi } from "@/lib/server/event-service";
import { loadEvents, saveEvents } from "@/lib/server/events-persistence";
import type { RegistrationAttemptStep } from "@/lib/registration-attempt";
import { normalizeAttemptPhone } from "@/lib/registration-attempt";
import { registrationAttributionFromResolved } from "@/lib/lead-attribution/snapshot";
import { resolveActiveLeadAttribution } from "@/lib/lead-attribution/resolve";
import type { RegistrationAttributionSnapshot } from "@/lib/lead-attribution/snapshot";
import type { RegistrationSource } from "@/lib/registration-source";
import type { Event } from "@/types";
import {
  finalizeRegistrationAttempts,
  getRegistrationAttempt,
  listInProgressRegistrationAttemptsForPhone,
} from "@/lib/server/registration-attempt-store";
import {
  registrationAttemptLastStepForSource,
  resolveStudentRegistrationAttemptForCompletion,
} from "@/lib/server/registration-attempt-attribution";
import { isPrismaRegistrationPersistence } from "@/lib/server/registration-persistence-mode";
import { prisma } from "@/lib/server/prisma";
import { validateOnSpotStudent } from "@/lib/on-spot/validation";
import {
  createPrismaRegistration,
  deletePrismaRegistration,
  findPrismaStudentByEmail,
  findPrismaStudentByPhone,
  findPrismaStudentDuplicate,
  getPrismaRegistration,
  isPrismaUniqueConstraintError,
  listPrismaRegistrations,
  patchPrismaRegistration,
} from "@/lib/server/registration-prisma-store";
import {
  loadRawRegistrations,
  loadRegistrations,
  saveRegistrations,
} from "@/lib/server/registrations-persistence";
import {
  duplicateMessageForKind,
  checkFileRegistrationCategoryPhoneDuplicate,
} from "@/lib/registration-category-duplicates";
import { checkRegistrationCategoryPhoneDuplicate as checkPrismaCategoryPhoneDuplicate } from "@/lib/server/registration-category-duplicate-store";
import { resetWhatsAppConversationsForDeletedRegistration } from "@/lib/server/whatsapp/whatsapp-conversation-store";
import { cancelPendingPostRegistrationGrowthForRegistration } from "@/lib/server/whatsapp/whatsapp-post-registration-store";
import { generateId } from "@/lib/utils";
import type {
  PartnerRegistrationEntry,
  Registration,
  RegistrationKind,
  SchoolRegistration,
  StudentAmbassadorRegistration,
  StudentRegistration,
} from "@/types";

export type RegistrationServiceError = {
  status: number;
  body: Record<string, unknown>;
};

export type RegistrationCreateResult =
  | { ok: true; registration: Registration }
  | { ok: false; error: RegistrationServiceError };

export type RegistrationDuplicateCheckResult = {
  duplicate: boolean;
  message: string | null;
  registration: {
    id: string;
    registrationNumber: string;
    studentName: string;
    email: string;
    phone: string;
  } | null;
};

export type StudentRegistrationDuplicateResolutionResult = {
  resolution: StudentRegistrationDuplicateResolution;
  registration: RegistrationDuplicateCheckResult["registration"];
};

function toDuplicateRegistrationPayload(
  registration: StudentRegistration
): RegistrationDuplicateCheckResult["registration"] {
  return duplicatePayload(registration);
}

export async function resolveStudentRegistrationDuplicate(input: {
  eventId?: string;
  email?: string;
  phone?: string;
  excludeId?: string;
}): Promise<StudentRegistrationDuplicateResolutionResult> {
  if (isPrismaRegistrationPersistence()) {
    const phone = input.phone?.trim() ?? "";
    const email = input.email?.trim() ?? "";
    const phoneMatch =
      phone.length > 0 ? await findPrismaStudentByPhone(input) : null;
    const emailMatch =
      email.length > 0 ? await findPrismaStudentByEmail(input) : null;
    const phoneStudent =
      phoneMatch && isStudentRegistration(phoneMatch) ? phoneMatch : null;
    const emailStudent =
      emailMatch && isStudentRegistration(emailMatch) ? emailMatch : null;
    const resolution = resolveStudentRegistrationDuplicateResolution(
      phoneStudent,
      emailStudent
    );
    const registration = duplicateResolutionToRegistrationPayload(resolution);
    return { resolution, registration };
  }

  const phoneMatch = findStudentRegistrationByPhone(loadRawRegistrations(), input);
  const emailMatch = input.email?.trim()
    ? findStudentRegistrationByEmail(loadRawRegistrations(), input)
    : null;
  const resolution = resolveStudentRegistrationDuplicateResolution(
    phoneMatch,
    emailMatch
  );
  const registration = duplicateResolutionToRegistrationPayload(resolution);
  return { resolution, registration };
}

function duplicateResolutionToRegistrationPayload(
  resolution: StudentRegistrationDuplicateResolution
): RegistrationDuplicateCheckResult["registration"] {
  switch (resolution.outcome) {
    case "phone":
    case "email":
    case "both":
      return toDuplicateRegistrationPayload(resolution.registration);
    default:
      return null;
  }
}

export async function checkRegistrationCategoryPhoneDuplicate(input: {
  eventId: string;
  kind: RegistrationKind;
  phone?: string;
  excludeId?: string;
}): Promise<{ duplicate: boolean; message: string | null }> {
  if (isPrismaRegistrationPersistence()) {
    return checkPrismaCategoryPhoneDuplicate(input);
  }
  return checkFileRegistrationCategoryPhoneDuplicate(loadRawRegistrations(), input);
}

export async function checkStudentRegistrationDuplicate(input: {
  eventId?: string;
  email?: string;
  phone?: string;
}): Promise<RegistrationDuplicateCheckResult> {
  if (!input.email?.trim() && !input.phone?.trim()) {
    return {
      duplicate: false,
      message: null,
      registration: null,
    };
  }

  if (isPrismaRegistrationPersistence()) {
    const duplicate = await findPrismaStudentDuplicate(input);
    return {
      duplicate: Boolean(duplicate),
      message: duplicate ? DUPLICATE_STUDENT_REGISTRATION_MESSAGE : null,
      registration:
        duplicate && isStudentRegistration(duplicate)
          ? duplicatePayload(duplicate)
          : null,
    };
  }

  const duplicate = findStudentRegistrationDuplicate(loadRawRegistrations(), {
    ...(input.eventId ? { eventId: input.eventId } : {}),
    ...(input.email ? { email: input.email } : {}),
    ...(input.phone ? { phone: input.phone } : {}),
  });

  return {
    duplicate: Boolean(duplicate),
    message: duplicate ? DUPLICATE_STUDENT_REGISTRATION_MESSAGE : null,
    registration: duplicate ? duplicatePayload(duplicate) : null,
  };
}

function duplicatePayload(
  duplicate: StudentRegistration
): RegistrationDuplicateCheckResult["registration"] {
  return {
    id: duplicate.id,
    registrationNumber: duplicate.registrationNumber,
    studentName: duplicate.studentName,
    email: duplicate.email,
    phone: duplicate.phone,
  };
}

export function scheduleStudentWelcomeEmail(registration: Registration): void {
  if (!isStudentRegistration(registration)) return;
  if (!registration.email?.trim()) return;

  void sendStudentWelcomeEmail({
    to: registration.email,
    name: registration.studentName,
    registrationId: registration.registrationNumber,
  })
    .then((result) => {
      if (!result.ok) {
        console.error(
          `[email] Student welcome failed for ${registration.registrationNumber}:`,
          result.error
        );
        return;
      }
      console.info(
        `[email] Student welcome sent for ${registration.registrationNumber} (${result.id})`
      );
    })
    .catch((error) => {
      console.error(
        `[email] Student welcome unexpected error for ${registration.registrationNumber}:`,
        error
      );
    });
}

export async function listRegistrationsForApi(): Promise<Registration[]> {
  if (isPrismaRegistrationPersistence()) {
    return listPrismaRegistrations();
  }
  return loadRegistrations();
}

export async function getRegistrationForApi(
  id: string
): Promise<Registration | null> {
  if (isPrismaRegistrationPersistence()) {
    return getPrismaRegistration(id);
  }

  const registration = loadRawRegistrations().find((entry) => entry.id === id);
  if (!registration) return null;
  return resolveRegistration(registration, await listEventsForApi());
}

export type StudentRegistrationCreateOptions = {
  /** Valid Admin session on POST /api/registrations — never from client body. */
  isAdminRequest?: boolean;
  /** Trusted server-side callers (e.g. WhatsApp completion) — never from HTTP. */
  trustedInternalRegistration?: boolean;
  phoneVerificationToken?: string;
  /** Server-owned attempt id. Public callers cannot choose the source. */
  attemptId?: string | null;
  /** Trusted snapshot from WhatsApp conversation — never from HTTP body text fields. */
  attributionSnapshot?: RegistrationAttributionSnapshot | null;
  /**
   * Server-only bulk import. Optional email, gender, board and city, no OTP,
   * and no automatic messages unless suppressEmail is false.
   */
  bulkImport?: {
    suppressEmail: boolean;
    attribution: RegistrationAttributionSnapshot | null;
    bulkImportId: string;
    /** Already loaded for this batch. Avoids reading the full event catalog per student. */
    catalogEvent?: Event;
  };
  /** Event-day registration. Email stays optional and WhatsApp growth is not scheduled. */
  onSpot?: {
    operationId: string;
    seminarIds: string[];
    expectedDate: string;
    now: Date;
    operatorId: string | null;
    sendConfirmationEmail: boolean;
    /** True only when this call is a verified replay of a committed operation. */
    replay?: boolean;
  };
};

async function resolveStudentAttributionForCreate(
  input: CreateStudentRegistrationInput,
  options: StudentRegistrationCreateOptions,
  attempt: Awaited<ReturnType<typeof getRegistrationAttempt>> | null
): Promise<RegistrationAttributionSnapshot | null> {
  if (options.bulkImport) return options.bulkImport.attribution;
  if (options.onSpot) {
    return {
      leadSource: "On-Spot Registration",
      leadSubSource: "Event day",
      attributionTrackingCode: options.onSpot.operationId,
    };
  }
  if (options.isAdminRequest) return null;
  if (options.attributionSnapshot) return options.attributionSnapshot;

  const code =
    input.trackingCode?.trim() ||
    attempt?.attributionTrackingCode?.trim() ||
    null;
  const resolved = resolveActiveLeadAttribution(code);
  return resolved ? registrationAttributionFromResolved(resolved) : null;
}

function resolveCompletedStudentSource(
  options: StudentRegistrationCreateOptions
): RegistrationSource {
  if (options.trustedInternalRegistration) return "WHATSAPP";
  if (options.isAdminRequest) return "DIRECT_ENTRY";
  return "WEBSITE";
}

function attemptLastStepForSource(
  source: RegistrationSource
): RegistrationAttemptStep | undefined {
  if (source === "WHATSAPP") return "FINISH_REGISTRATION";
  if (source === "WEBSITE") return "INTERESTS";
  return undefined;
}

export async function createStudentRegistration(
  body: Partial<CreateStudentRegistrationInput>,
  options: StudentRegistrationCreateOptions = {}
): Promise<RegistrationCreateResult> {
  if (options.bulkImport && !options.isAdminRequest) {
    return {
      ok: false,
      error: { status: 403, body: { error: "Forbidden" } },
    };
  }

  const suppliedEvent = options.bulkImport?.catalogEvent;
  const requestedEventId = body.eventId?.trim() ?? "";
  const events =
    suppliedEvent && suppliedEvent.id === requestedEventId
      ? [suppliedEvent]
      : await listEventsForApi();
  let validated: { data: CreateStudentRegistrationInput };
  if (options.bulkImport) {
    const eventId = body.eventId?.trim() ?? "";
    const bulkEvent = events.find((item) => item.id === eventId);
    if (!bulkEvent) {
      return {
        ok: false,
        error: { status: 400, body: { error: "Selected event was not found" } },
      };
    }
    const evaluation = evaluateBulkStudentRow(
      {
        eventId,
        studentName: body.studentName ?? "",
        email: body.email ?? "",
        phone: body.phone ?? "",
        college: body.college ?? "",
        classLabel: body.classLabel ?? "",
        interestedStream: body.interestedStream ?? "",
        board: body.board ?? "",
        gender: body.gender ?? "",
        city: body.city ?? "",
        seminarInterests: body.seminarInterests ?? [],
        seminarIds: body.seminarIds ?? [],
      },
      bulkEvent
    );
    if (!evaluation.data) {
      return {
        ok: false,
        error: {
          status: 400,
          body: {
            error: evaluation.errors.join(" ") || "Invalid student registration",
          },
        },
      };
    }
    validated = { data: evaluation.data };
  } else if (options.onSpot) {
    const seminarRows = isPrismaRegistrationPersistence()
      ? await prisma.seminar.findMany({
          where: { eventId: requestedEventId },
          select: {
            id: true,
            eventId: true,
            title: true,
            date: true,
            startTime: true,
            endTime: true,
            hall: true,
          },
        })
      : [];
    const onSpotResult = validateOnSpotStudent({
      eventId: requestedEventId,
      studentName: body.studentName ?? "",
      email: body.email ?? "",
      phone: body.phone ?? "",
      college: body.college ?? "",
      classLabel: body.classLabel ?? "",
      interestedStream: body.interestedStream ?? "",
      board: body.board ?? "",
      gender: body.gender ?? "",
      city: body.city ?? "",
      parentPhone: body.parentPhone ?? "",
      seminarIds: options.onSpot.seminarIds,
      selectedDate: options.onSpot.expectedDate,
      seminars: seminarRows,
      now: options.onSpot.now,
    });
    if (!onSpotResult.ok) {
      return {
        ok: false,
        error: {
          status: onSpotResult.status,
          body: { error: onSpotResult.error, code: onSpotResult.code },
        },
      };
    }
    validated = { data: onSpotResult.data };
  } else {
    const result = validateRegistrationCreate({ ...body, kind: "student" }, events);
    if (!result.ok) {
      return {
        ok: false,
        error: { status: 400, body: { error: result.error } },
      };
    }
    if (result.data.kind !== "student") {
      return {
        ok: false,
        error: { status: 400, body: { error: "Invalid student registration" } },
      };
    }
    validated = { data: result.data };
  }

  const event = events.find((item) => item.id === validated.data.eventId);
  if (!event) {
    return {
      ok: false,
      error: { status: 400, body: { error: "Selected event was not found" } },
    };
  }

  const bypassPhoneVerification =
    options.isAdminRequest ||
    options.trustedInternalRegistration ||
    Boolean(options.onSpot);

  if (!bypassPhoneVerification) {
    const token = options.phoneVerificationToken?.trim() ?? "";
    if (!token) {
      return {
        ok: false,
        error: {
          status: 400,
          body: {
            error:
              "Please verify your mobile number with OTP before registering.",
          },
        },
      };
    }

    const verification = consumePhoneVerification({
      phone: validated.data.phone,
      purpose: "student_registration",
      verificationToken: token,
      consume: true,
    });
    if (!verification.ok) {
      return {
        ok: false,
        error: {
          status: verification.status,
          body: { error: verification.error },
        },
      };
    }
  }

  const duplicateResult = await checkStudentRegistrationDuplicate({
    eventId: validated.data.eventId,
    email: validated.data.email,
    phone: validated.data.phone,
  });
  if (duplicateResult.duplicate) {
    return {
      ok: false,
      error: {
        status: 409,
        body: {
          error: DUPLICATE_STUDENT_REGISTRATION_MESSAGE,
          duplicate: true,
        },
      },
    };
  }

  const phoneLast10 = normalizeAttemptPhone(validated.data.phone).phoneLast10;

  let source: RegistrationSource;
  let attemptId: string | null;
  let attemptLastStep: RegistrationAttemptStep | undefined;
  let linkedAttempt: Awaited<ReturnType<typeof getRegistrationAttempt>> = null;

  if (options.bulkImport) {
    source = "DIRECT_ENTRY";
    const openAttempts = await listInProgressRegistrationAttemptsForPhone({
      eventId: event.id,
      phoneLast10: phoneLast10 ?? "",
    });
    const newest = [...openAttempts].sort((left, right) =>
      right.lastActivityAt.localeCompare(left.lastActivityAt)
    )[0];
    attemptId = newest?.id ?? null;
    linkedAttempt = newest ?? null;
    attemptLastStep = undefined;
  } else if (options.onSpot || options.isAdminRequest || options.trustedInternalRegistration) {
    source = options.onSpot ? "DIRECT_ENTRY" : resolveCompletedStudentSource(options);
    attemptId =
      options.onSpot || options.isAdminRequest
        ? null
        : options.attemptId?.trim() || null;
    attemptLastStep = attemptLastStepForSource(source);
    if (attemptId) {
      linkedAttempt = await getRegistrationAttempt(attemptId);
      const expectedSource = source === "WHATSAPP" ? "WHATSAPP" : "WEBSITE";
      if (
        !linkedAttempt ||
        linkedAttempt.status !== "IN_PROGRESS" ||
        linkedAttempt.source !== expectedSource ||
        linkedAttempt.eventId !== event.id ||
        (linkedAttempt.phoneLast10 &&
          phoneLast10 &&
          linkedAttempt.phoneLast10 !== phoneLast10)
      ) {
        return {
          ok: false,
          error: {
            status: 400,
            body: {
              error: "Registration attempt is not open for this mobile number.",
            },
          },
        };
      }
    }
  } else {
    const resolved = await resolveStudentRegistrationAttemptForCompletion({
      eventId: event.id,
      phoneLast10,
      clientAttemptId: options.attemptId,
    });
    if (!resolved.ok) {
      return {
        ok: false,
        error: { status: 400, body: { error: resolved.error } },
      };
    }
    source = resolved.value.source;
    attemptId = resolved.value.attemptId;
    linkedAttempt = resolved.value.linkedAttempt;
    attemptLastStep = registrationAttemptLastStepForSource(source);
  }

  const attribution = await resolveStudentAttributionForCreate(
    validated.data,
    options,
    linkedAttempt
  );

  if (isPrismaRegistrationPersistence()) {
    try {
      const created = await createPrismaRegistration(validated.data, event, {
        source,
        attemptId,
        attemptLastStep,
        attribution,
        blankOptionalsAsNull: Boolean(options.bulkImport || options.onSpot),
        bulkImportId: options.bulkImport?.bulkImportId ?? null,
        seminarIds: options.onSpot?.seminarIds,
        attendance: options.onSpot
          ? {
              now: options.onSpot.now,
              operatorId: options.onSpot.operatorId,
              expectedDate: options.onSpot.expectedDate,
            }
          : undefined,
      });
      const sendConfirmation = options.onSpot
        ? options.onSpot.sendConfirmationEmail && !options.onSpot.replay
        : !options.bulkImport?.suppressEmail;
      if (sendConfirmation) {
        scheduleStudentWelcomeEmail(created);
      }
      return { ok: true, registration: created };
    } catch (error) {
      if (error instanceof Error && error.message === "ON_SPOT_SEMINAR") {
        return {
          ok: false,
          error: {
            status: 400,
            body: { error: "One or more seminars are not available.", code: "seminar_date" },
          },
        };
      }
      if (error instanceof Error && error.message === "ON_SPOT_SEMINAR_DATE") {
        return {
          ok: false,
          error: {
            status: 400,
            body: {
              error: "One or more seminars are not scheduled on the selected date.",
              code: "seminar_date",
            },
          },
        };
      }
      if (error instanceof Error && error.message === "ON_SPOT_DATE_MISMATCH") {
        return {
          ok: false,
          error: {
            status: 409,
            body: {
              error: "On-Spot Registration is not currently available for the selected date.",
              code: "date_unavailable",
            },
          },
        };
      }
      if (isPrismaUniqueConstraintError(error)) {
        return {
          ok: false,
          error: {
            status: 409,
            body: {
              error: DUPLICATE_STUDENT_REGISTRATION_MESSAGE,
              duplicate: true,
            },
          },
        };
      }
      if (
        error instanceof Error &&
        error.message === "Registration attempt could not be completed"
      ) {
        return {
          ok: false,
          error: {
            status: 400,
            body: {
              error: "Registration attempt is not open for this mobile number.",
            },
          },
        };
      }
      throw error;
    }
  }

  const registrations = loadRawRegistrations();
  const now = new Date().toISOString();
  const created = buildRegistrationFromInput(
    validated.data,
    event,
    registrations,
    `reg-${generateId()}`,
    now,
    source,
    attribution
      ? {
          leadSource: attribution.leadSource,
          leadSubSource: attribution.leadSubSource,
        }
      : undefined
  );

  saveRegistrations([created, ...registrations]);
  try {
    await finalizeRegistrationAttempts({
      attemptId,
      eventId: event.id,
      registrationId: created.id,
      phone: validated.data.phone,
      email: validated.data.email,
      lastStep: attemptLastStep,
      seminarInterests: validated.data.seminarInterests,
      completedAt: new Date(now),
    });
  } catch (error) {
    saveRegistrations(registrations);
    if (
      error instanceof Error &&
      error.message === "Registration attempt could not be completed"
    ) {
      return {
        ok: false,
        error: {
          status: 400,
          body: {
            error: "Registration attempt is not open for this mobile number.",
          },
        },
      };
    }
    throw error;
  }

  const nextEvents = events.map((item) =>
    item.id === event.id
      ? {
          ...item,
          registrationCount: (item.registrationCount ?? 0) + 1,
          updatedAt: now,
        }
      : item
  );
  saveEvents(nextEvents);

  const resolved = resolveRegistration(created, nextEvents);
  if (!options.bulkImport?.suppressEmail) {
    scheduleStudentWelcomeEmail(resolved);
  }
  return { ok: true, registration: resolved };
}

export async function createRegistrationForApi(
  body: Partial<CreateRegistrationInput> & {
    kind?: CreateRegistrationInput["kind"];
    client?: string;
    source?: string;
    attemptId?: string;
  },
  request: Request,
  options: { isAdminRequest?: boolean } = {}
): Promise<RegistrationCreateResult> {
  const events = await listEventsForApi();
  const validated = validateRegistrationCreate(body, events);
  if (!validated.ok) {
    return {
      ok: false,
      error: { status: 400, body: { error: validated.error } },
    };
  }

  const event = events.find((item) => item.id === validated.data.eventId);
  if (!event) {
    return {
      ok: false,
      error: { status: 400, body: { error: "Selected event was not found" } },
    };
  }

  if (validated.data.kind === "student") {
    const token = validated.data.phoneVerificationToken?.trim() ?? "";

    return createStudentRegistration(validated.data, {
      isAdminRequest: options.isAdminRequest,
      phoneVerificationToken: token,
      attemptId: options.isAdminRequest ? null : body.attemptId,
    });
  }

  const categoryPhone =
    validated.data.kind === "school"
      ? validated.data.schoolContactNumber
      : validated.data.kind === "partner_registration"
        ? validated.data.partnerRegContactNumber
        : validated.data.kind === "student_ambassador"
          ? validated.data.ambassadorPhone
          : undefined;

  const categoryDuplicate = await checkRegistrationCategoryPhoneDuplicate({
    eventId: event.id,
    kind: validated.data.kind,
    phone: categoryPhone,
  });
  if (categoryDuplicate.duplicate) {
    return {
      ok: false,
      error: {
        status: 409,
        body: {
          error: categoryDuplicate.message ?? "Duplicate registration",
          duplicate: true,
        },
      },
    };
  }

  if (isPrismaRegistrationPersistence()) {
    try {
      const created = await createPrismaRegistration(validated.data, event);
      scheduleStudentWelcomeEmail(created);
      return { ok: true, registration: created };
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        const message =
          duplicateMessageForKind(validated.data.kind) ??
          DUPLICATE_STUDENT_REGISTRATION_MESSAGE;
        return {
          ok: false,
          error: {
            status: 409,
            body: {
              error: message,
              duplicate: true,
            },
          },
        };
      }
      if (
        error instanceof Error &&
        (error as Error & { status?: number }).status === 409
      ) {
        return {
          ok: false,
          error: {
            status: 409,
            body: {
              error: error.message,
              duplicate: true,
            },
          },
        };
      }
      throw error;
    }
  }

  const registrations = loadRawRegistrations();
  const now = new Date().toISOString();
  const created = buildRegistrationFromInput(
    validated.data,
    event,
    registrations,
    `reg-${generateId()}`,
    now
  );

  saveRegistrations([created, ...registrations]);

  const resolved = resolveRegistration(created, events);
  scheduleStudentWelcomeEmail(resolved);
  return { ok: true, registration: resolved };
}

export async function patchRegistrationForApi(
  id: string,
  patch: Partial<Registration>
): Promise<Registration | null> {
  if (isPrismaRegistrationPersistence()) {
    try {
      return await patchPrismaRegistration(id, patch);
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        throw Object.assign(new Error(DUPLICATE_STUDENT_REGISTRATION_MESSAGE), {
          status: 409,
          duplicate: true,
        });
      }
      if (
        error instanceof Error &&
        (error as Error & { status?: number }).status === 409
      ) {
        throw error;
      }
      throw error;
    }
  }

  const registrations = loadRawRegistrations();
  const idx = registrations.findIndex((entry) => entry.id === id);
  if (idx === -1) return null;

  const existing = registrations[idx];
  const schoolPatch = patch as Partial<SchoolRegistration>;
  const partnerPatch = patch as Partial<PartnerRegistrationEntry>;
  const ambassadorPatch = patch as Partial<StudentAmbassadorRegistration>;
  const phonePatch =
    existing.kind === "school" && schoolPatch.schoolContactNumber !== undefined
      ? schoolPatch.schoolContactNumber
      : existing.kind === "partner_registration" &&
          partnerPatch.partnerRegContactNumber !== undefined
        ? partnerPatch.partnerRegContactNumber
        : existing.kind === "student_ambassador" &&
            ambassadorPatch.ambassadorPhone !== undefined
          ? ambassadorPatch.ambassadorPhone
          : undefined;

  if (phonePatch && existing.kind !== "student") {
    const dup = checkFileRegistrationCategoryPhoneDuplicate(registrations, {
      eventId: existing.eventId,
      kind: existing.kind,
      phone: phonePatch,
      excludeId: id,
    });
    if (dup.duplicate) {
      throw Object.assign(new Error(dup.message ?? "Duplicate registration"), {
        status: 409,
        duplicate: true,
      });
    }
  }

  const updated = {
    ...existing,
    ...patch,
    id: existing.id,
    kind: existing.kind,
    updatedAt: new Date().toISOString(),
  } as Registration;

  const next = [...registrations];
  next[idx] = updated;
  saveRegistrations(next);
  return resolveRegistration(updated, await listEventsForApi());
}

export async function deleteRegistrationForApi(
  id: string
): Promise<{ success: true; id: string } | null> {
  if (isPrismaRegistrationPersistence()) {
    const result = await deletePrismaRegistration(id);
    return result ? { success: true, id: result.id } : null;
  }

  const registrations = loadRawRegistrations();
  const removed = registrations.find((entry) => entry.id === id);
  if (!removed) return null;

  saveRegistrations(registrations.filter((entry) => entry.id !== id));

  await resetWhatsAppConversationsForDeletedRegistration(id);
  if (isPrismaRegistrationPersistence()) {
    await cancelPendingPostRegistrationGrowthForRegistration(id);
  }

  const events = loadEvents();
  const eventId = removed.eventId;
  if (removed.kind === "student" && events.some((event) => event.id === eventId)) {
    const now = new Date().toISOString();
    saveEvents(
      events.map((event) =>
        event.id === eventId
          ? {
              ...event,
              registrationCount: Math.max(0, (event.registrationCount ?? 0) - 1),
              updatedAt: now,
            }
          : event
      )
    );
  }

  return { success: true, id };
}
