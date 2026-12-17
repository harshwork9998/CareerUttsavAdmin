export const BULK_MAX_ROWS = 5000;
/** Maximum students created by one continuation request. */
export const BULK_BATCH_SIZE = 8;
/**
 * Stop claiming further rows once a continuation has used this much time.
 * Kept well under a 30–60 second proxy timeout, including remote database latency.
 */
export const BULK_REQUEST_BUDGET_MS = 12_000;
export const BULK_MAX_BYTES = 8 * 1024 * 1024;

export const BULK_REGISTRATIONS_SHEET = "Registrations";
export const BULK_LISTS_SHEET = "Lists";
export const BULK_INSTRUCTIONS_SHEET = "Instructions";
export const BULK_SEMINAR_MAP_SHEET = "SeminarMap";

export const BULK_STUDENT_COLUMNS = [
  { key: "studentName", header: "Student Name", required: true },
  { key: "mobile", header: "Mobile", required: true },
  { key: "college", header: "School/College", required: true },
  { key: "classLabel", header: "Class", required: true },
  { key: "interestedStream", header: "Stream", required: true },
  { key: "email", header: "Email", required: false },
  { key: "gender", header: "Gender", required: false },
  { key: "board", header: "Board", required: false },
  { key: "city", header: "City", required: false },
] as const;

export const BULK_MSG = {
  noSeminar: "At least one seminar must be selected.",
  tooManySeminars: "A maximum of three seminars may be selected.",
  invalidSeminar: "Invalid seminar selection. Enter Yes, No or leave blank.",
  nameRequired: "Student Name is required.",
  mobileRequired: "Mobile is required.",
  mobileAmbiguous:
    "Mobile number could not be read unambiguously. Format the cell as text.",
  collegeRequired: "School/College is required.",
  classRequired: "Class is required.",
  classInvalid: "Class is not a supported value.",
  streamRequired: "Stream is required.",
  streamInvalid: "Stream is not a supported value.",
  boardInvalid: "Board is not a supported value.",
  genderInvalid: "Gender is not a supported value.",
  cityInvalid: "City must be at least 2 characters.",
  emailInvalid: "Email is not a valid email address.",
  existingMobile: "This mobile number is already registered for this event.",
  existingEmail: "This email address is already registered for this event.",
  inFileMobile: "This mobile number is duplicated in the uploaded file.",
  inFileEmail: "This email address is duplicated in the uploaded file.",
  alreadyImported: "This file was already imported for the selected event.",
} as const;
