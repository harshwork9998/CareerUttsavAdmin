import type { RegistrationCheckInView } from "@/lib/server/registration-check-in-types";
import { formatDateTimeKolkata } from "@/lib/utils";

export type GateResultTone = "success" | "rejected" | "network";

export type GateCheckInStudent = {
  studentName?: string;
  registrationNumber?: string;
  college?: string;
  classLabel?: string;
  interestedStream?: string;
};

export type GateCheckInCard = {
  tone: GateResultTone;
  heading: string;
  message: string;
  studentName?: string;
  passId?: string;
  institution?: string;
  classAndStream?: string;
  previousCheckIn?: string;
  retryable: boolean;
  showNextStudent: true;
};

export function gateClassAndStream(
  classLabel?: string,
  stream?: string
): string | undefined {
  const parts = [classLabel?.trim(), stream?.trim()].filter(
    (part): part is string => Boolean(part)
  );
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function presentStudent(student: GateCheckInStudent | undefined): Pick<
  GateCheckInCard,
  "studentName" | "passId" | "institution" | "classAndStream"
> {
  if (!student) return {};
  const studentName = student.studentName?.trim() || undefined;
  const passId = student.registrationNumber?.trim() || undefined;
  const institution = student.college?.trim() || undefined;
  const classAndStream = gateClassAndStream(student.classLabel, student.interestedStream);
  return {
    ...(studentName ? { studentName } : {}),
    ...(passId ? { passId } : {}),
    ...(institution ? { institution } : {}),
    ...(classAndStream ? { classAndStream } : {}),
  };
}

export function gateCardFromView(view: RegistrationCheckInView): GateCheckInCard {
  const student = presentStudent(view);
  if (view.alreadyCheckedIn) {
    const previousCheckIn = view.checkInTime?.trim()
      ? `${formatDateTimeKolkata(view.checkInTime)} IST`
      : undefined;
    return {
      tone: "rejected",
      heading: "ALREADY CHECKED IN",
      message: "This student has already checked in today.",
      ...student,
      ...(previousCheckIn ? { previousCheckIn } : {}),
      retryable: false,
      showNextStudent: true,
    };
  }
  return {
    tone: "success",
    heading: "CHECKED IN",
    message: "Entry permitted.",
    ...student,
    retryable: false,
    showNextStudent: true,
  };
}

function studentFromError(error: unknown): GateCheckInStudent | undefined {
  if (!error || typeof error !== "object" || !("student" in error)) return undefined;
  const student = (error as { student?: unknown }).student;
  if (!student || typeof student !== "object") return undefined;
  return student as GateCheckInStudent;
}

export function gateCardFromFailure(error: unknown): GateCheckInCard {
  const status =
    error && typeof error === "object" && "status" in error
      ? Number((error as { status?: number }).status)
      : undefined;
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: string }).code ?? "")
      : "";
  const rawMessage = error instanceof Error ? error.message.trim() : "";
  const network =
    !(error instanceof Error) ||
    error.name === "TypeError" ||
    /failed to fetch|network|load failed/i.test(rawMessage) ||
    (typeof status === "number" && status >= 500) ||
    /^Check-in failed \(\d+\)$/.test(rawMessage);

  if (network) {
    return {
      tone: "network",
      heading: "CONNECTION PROBLEM",
      message:
        "The check-in could not be confirmed. This pass was not marked invalid. Retry, or continue with the next student.",
      retryable: true,
      showNextStudent: true,
    };
  }

  const student = presentStudent(studentFromError(error));
  if (code === "event_mismatch") {
    return {
      tone: "rejected",
      heading: "WRONG EVENT",
      message: "This pass belongs to a different event.",
      ...student,
      retryable: false,
      showNextStudent: true,
    };
  }
  if (code === "forbidden" || status === 403) {
    return {
      tone: "rejected",
      heading: "NOT ALLOWED",
      message: "This account cannot check students in.",
      retryable: false,
      showNextStudent: true,
    };
  }
  if (/food coupon/i.test(rawMessage)) {
    return {
      tone: "rejected",
      heading: "INVALID PASS",
      message: "This is a food coupon, not an entry pass.",
      retryable: false,
      showNextStudent: true,
    };
  }
  if (/not eligible/i.test(rawMessage) || code === "not_eligible") {
    return {
      tone: "rejected",
      heading: "REGISTRATION NOT ELIGIBLE",
      message: "This registration cannot be checked in.",
      ...student,
      retryable: false,
      showNextStudent: true,
    };
  }
  if (code === "invalid_registration" || status === 404) {
    return {
      tone: "rejected",
      heading: "REGISTRATION NOT FOUND",
      message: "No registration matches this pass.",
      retryable: false,
      showNextStudent: true,
    };
  }
  return {
    tone: "rejected",
    heading: "INVALID PASS",
    message: "This pass could not be accepted.",
    retryable: false,
    showNextStudent: true,
  };
}
