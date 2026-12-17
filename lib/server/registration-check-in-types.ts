import type { RegistrationStatus } from "@/types";

export type RegistrationCheckInPayload = {
  eventId: string;
  qrPayload?: string;
  registrationNumber?: string;
  registrationId?: string;
};

export type RegistrationCheckInView = {
  id: string;
  registrationNumber: string;
  studentName: string;
  classLabel?: string;
  college?: string;
  interestedStream?: string;
  phoneMasked?: string;
  status: RegistrationStatus;
  checkInTime?: string;
  /** IST calendar date (YYYY-MM-DD) of this scan's attendance row. */
  attendanceDate?: string;
  eventId: string;
  eventTitle: string;
  alreadyCheckedIn: boolean;
};

export type RegistrationCheckInErrorCode =
  | "invalid_request"
  | "invalid_registration"
  | "event_mismatch"
  | "forbidden";

export type RegistrationCheckInServiceResult =
  | { ok: true; data: RegistrationCheckInView }
  | {
      ok: false;
      code: RegistrationCheckInErrorCode;
      message: string;
      status: number;
      student?: {
        studentName: string;
        registrationNumber: string;
        college?: string;
        classLabel?: string;
        interestedStream?: string;
      };
    };
