import { getRegistrationDisplayName } from "@/features/registrations/registration-table-config";
import { isStudentRegistration } from "@/lib/registration-kinds";
import { canonicalizeClassLabel } from "@/lib/registration-validation";
import type { RegistrationCheckInView } from "@/lib/server/registration-check-in-types";
import type { Registration } from "@/types";

export function maskPhoneForCheckIn(phone: string | undefined): string | undefined {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 4) return undefined;
  const last4 = digits.slice(-4);
  return `******${last4}`;
}

function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? "";
  return trimmed || undefined;
}

function collegeForCheckIn(registration: Registration): string | undefined {
  if (isStudentRegistration(registration)) return optionalText(registration.college);
  if (registration.kind === "school") return optionalText(registration.schoolName);
  return undefined;
}

function streamForCheckIn(registration: Registration): string | undefined {
  if (!isStudentRegistration(registration)) return undefined;
  return optionalText(registration.interestedStream);
}

function classLabelForCheckIn(registration: Registration): string | undefined {
  if (isStudentRegistration(registration)) {
    return canonicalizeClassLabel(registration.classLabel) || undefined;
  }
  if (registration.kind === "student_ambassador") {
    return canonicalizeClassLabel(registration.ambassadorClass) || undefined;
  }
  return undefined;
}

function phoneForCheckIn(registration: Registration): string | undefined {
  if (isStudentRegistration(registration)) return registration.phone;
  if (registration.kind === "student_ambassador") {
    return registration.ambassadorPhone;
  }
  return undefined;
}

export function registrationToCheckInView(
  registration: Registration,
  alreadyCheckedIn: boolean,
  attendance?: { attendanceDate: string; checkedInAt: string }
): RegistrationCheckInView {
  return {
    id: registration.id,
    registrationNumber: registration.registrationNumber,
    studentName: getRegistrationDisplayName(registration),
    classLabel: classLabelForCheckIn(registration),
    college: collegeForCheckIn(registration),
    interestedStream: streamForCheckIn(registration),
    phoneMasked: maskPhoneForCheckIn(phoneForCheckIn(registration)),
    status: alreadyCheckedIn ? registration.status : "Checked In",
    checkInTime: attendance?.checkedInAt ?? registration.checkInTime,
    attendanceDate: attendance?.attendanceDate,
    eventId: registration.eventId,
    eventTitle: registration.eventTitle,
    alreadyCheckedIn,
  };
}

export function registrationCheckInStudentSummary(registration: Registration): {
  studentName: string;
  registrationNumber: string;
  college?: string;
  classLabel?: string;
  interestedStream?: string;
} {
  return {
    studentName: getRegistrationDisplayName(registration),
    registrationNumber: registration.registrationNumber,
    college: collegeForCheckIn(registration),
    classLabel: classLabelForCheckIn(registration),
    interestedStream: streamForCheckIn(registration),
  };
}
