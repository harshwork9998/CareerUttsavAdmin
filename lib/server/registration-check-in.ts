import { isFoodCouponQrPayload } from "@/lib/coupons/food-coupon";
import { canCheckInRegistrations } from "@/lib/access-control";
import { resolveRegistration } from "@/lib/enrich-registration";
import { istCalendarDate } from "@/lib/registration-attendance";
import { listEventsForApi } from "@/lib/server/event-service";
import type { RoleName } from "@/types";
import {
  registrationCheckInStudentSummary,
  registrationToCheckInView,
} from "@/lib/server/registration-check-in-map";
import type {
  RegistrationCheckInPayload,
  RegistrationCheckInServiceResult,
} from "@/lib/server/registration-check-in-types";
import { isPrismaRegistrationPersistence } from "@/lib/server/registration-persistence-mode";
import { checkInPrismaRegistration } from "@/lib/server/registration-prisma-store";
import {
  loadRawRegistrations,
  saveRegistrations,
} from "@/lib/server/registrations-persistence";

export function resolveCheckInIdentifiers(
  input: RegistrationCheckInPayload
): {
  eventId: string;
  registrationNumber?: string;
  registrationId?: string;
  qrPayload?: string;
} | null {
  const eventId = input.eventId?.trim() ?? "";
  const qrPayload = input.qrPayload?.trim();
  const registrationNumber = input.registrationNumber?.trim();
  const registrationId = input.registrationId?.trim();
  if (!qrPayload && !registrationNumber && !registrationId) return null;

  return {
    eventId,
    ...(registrationNumber ? { registrationNumber } : {}),
    ...(registrationId ? { registrationId } : {}),
    ...(qrPayload ? { qrPayload } : {}),
  };
}

async function jsonCheckInRegistration(input: {
  eventId: string;
  registrationNumber?: string;
  registrationId?: string;
  qrPayload?: string;
  now?: Date;
}): Promise<RegistrationCheckInServiceResult> {
  const events = await listEventsForApi();
  const registrations = loadRawRegistrations();
  const idx = registrations.findIndex((entry) => {
    if (input.registrationNumber) {
      return entry.registrationNumber === input.registrationNumber;
    }
    if (input.registrationId) {
      return entry.id === input.registrationId;
    }
    if (input.qrPayload) {
      return (
        entry.registrationNumber === input.qrPayload || entry.id === input.qrPayload
      );
    }
    return false;
  });

  if (idx === -1) {
    return {
      ok: false,
      code: "invalid_registration",
      message: "Registration not found",
      status: 404,
    };
  }

  const existing = registrations[idx];
  const resolvedExisting = resolveRegistration(existing, events);

  if (input.eventId && existing.eventId !== input.eventId) {
    return {
      ok: false,
      code: "event_mismatch",
      message: "This registration belongs to a different event",
      status: 409,
      student: registrationCheckInStudentSummary(existing),
    };
  }

  const now = input.now ?? new Date();
  const attendanceDate = istCalendarDate(now);
  const attendanceDates = new Set(existing.attendanceDates ?? []);
  if (existing.checkInTime) {
    attendanceDates.add(istCalendarDate(new Date(existing.checkInTime)));
  }
  if (attendanceDates.has(attendanceDate)) {
    const checkedInAt = existing.checkInTime ?? now.toISOString();
    return {
      ok: true,
      data: registrationToCheckInView(resolvedExisting, true, {
        attendanceDate,
        checkedInAt,
      }),
    };
  }

  if (existing.status !== "Confirmed" && existing.status !== "Checked In") {
    return {
      ok: true,
      data: registrationToCheckInView(resolvedExisting, true),
    };
  }

  attendanceDates.add(attendanceDate);
  const updated = {
    ...existing,
    status: "Checked In" as const,
    checkInTime: existing.checkInTime ?? now.toISOString(),
    attendanceDates: [...attendanceDates],
    updatedAt: now.toISOString(),
  };

  const next = [...registrations];
  next[idx] = updated;
  saveRegistrations(next);

  return {
    ok: true,
    data: registrationToCheckInView(resolveRegistration(updated, events), false, {
      attendanceDate,
      checkedInAt: now.toISOString(),
    }),
  };
}

export async function checkInRegistrationForApi(
  input: RegistrationCheckInPayload,
  actor?: { id?: string; role: RoleName; now?: Date }
): Promise<RegistrationCheckInServiceResult> {
  if (actor && !canCheckInRegistrations(actor.role)) {
    return {
      ok: false,
      code: "forbidden",
      message: "Forbidden",
      status: 403,
    };
  }

  const resolved = resolveCheckInIdentifiers(input);
  if (!resolved) {
    return {
      ok: false,
      code: "invalid_request",
      message: "A registration QR or registration number is required",
      status: 400,
    };
  }

  if (
    [resolved.qrPayload, resolved.registrationNumber, resolved.registrationId].some(
      (value) => value && isFoodCouponQrPayload(value)
    )
  ) {
    return {
      ok: false,
      code: "invalid_registration",
      message: "This is a food coupon, not an entry pass.",
      status: 404,
    };
  }

  if (isPrismaRegistrationPersistence()) {
    const result = await checkInPrismaRegistration({
      ...resolved,
      operatorId: actor?.id ?? null,
      now: actor?.now,
    });
    if (result.outcome === "not_found") {
      return {
        ok: false,
        code: "invalid_registration",
        message: "Registration not found",
        status: 404,
      };
    }
    if (result.outcome === "event_mismatch") {
      return {
        ok: false,
        code: "event_mismatch",
      message: "This registration belongs to a different event",
      status: 409,
      student: registrationCheckInStudentSummary(result.registration),
    };
  }
  const alreadyCheckedIn = result.outcome === "already_checked_in";
    return {
      ok: true,
      data: registrationToCheckInView(result.registration, alreadyCheckedIn, {
        attendanceDate: result.attendanceDate,
        checkedInAt: result.checkedInAt,
      }),
    };
  }

  return jsonCheckInRegistration({ ...resolved, now: actor?.now });
}
