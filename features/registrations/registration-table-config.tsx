import {
  formatSeminarInterests,
  getPrimarySeminar,
} from "@/lib/enrich-registration";
import {
  isPartnerRegistrationEntry,
  isSchoolRegistration,
  isStudentAmbassadorRegistration,
  isStudentRegistration,
} from "@/lib/registration-kinds";
import { canonicalizeClassLabel } from "@/lib/registration-validation";
import { registrationSourceLabel } from "@/lib/registration-source";
import { registrationSourceSearchText } from "@/lib/registration-attempt";
import { eventDayAttendance } from "@/lib/registration-attendance";
import { formatDateTime } from "@/lib/utils";
import { StatusChip } from "@/components/shared";
import type { ColumnDef } from "@/components/shared";
import type { Registration, RegistrationKind } from "@/types";

export function getRegistrationDisplayName(registration: Registration): string {
  if (isStudentRegistration(registration)) return registration.studentName;
  if (isSchoolRegistration(registration)) return registration.schoolContactName;
  if (isPartnerRegistrationEntry(registration)) {
    return registration.partnerRegContactName;
  }
  if (isStudentAmbassadorRegistration(registration)) {
    return registration.ambassadorName;
  }
  return "—";
}

const registeredAtColumn: ColumnDef<Registration, unknown> = {
  accessorKey: "registeredAt",
  header: "Registration Date",
  cell: ({ row }) => (
    <span className="whitespace-nowrap text-sm">
      {row.original.registeredAt
        ? formatDateTime(row.original.registeredAt)
        : "—"}
    </span>
  ),
};

const passIdColumn: ColumnDef<Registration, unknown> = {
  accessorKey: "registrationNumber",
  header: "Pass ID",
  cell: ({ row }) => (
    <span className="whitespace-nowrap font-mono text-sm font-medium">
      {row.original.registrationNumber || "—"}
    </span>
  ),
};

const leadSourceColumn: ColumnDef<Registration, unknown> = {
  id: "leadSource",
  header: "Lead Source",
  accessorFn: (row) =>
    isStudentRegistration(row) ? row.leadSource?.trim() || "" : "",
  cell: ({ row }) => (
    <span className="text-sm text-foreground">
      {isStudentRegistration(row.original) && row.original.leadSource?.trim()
        ? row.original.leadSource
        : "—"}
    </span>
  ),
};

const leadSubSourceColumn: ColumnDef<Registration, unknown> = {
  id: "leadSubSource",
  header: "Lead Sub-source",
  accessorFn: (row) =>
    isStudentRegistration(row) ? row.leadSubSource?.trim() || "" : "",
  cell: ({ row }) => (
    <span className="text-sm text-foreground">
      {isStudentRegistration(row.original) && row.original.leadSubSource?.trim()
        ? row.original.leadSubSource
        : "—"}
    </span>
  ),
};

const sourceColumn: ColumnDef<Registration, unknown> = {
  id: "source",
  header: "Lead Medium",
  accessorFn: (row) =>
    isStudentRegistration(row) ? registrationSourceLabel(row.source) : "",
  cell: ({ row }) => (
    <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
      {isStudentRegistration(row.original)
        ? registrationSourceLabel(row.original.source)
        : "—"}
    </span>
  ),
};

function AttendanceDayCell({ present }: { present: boolean }) {
  if (!present) {
    return <span className="text-sm text-muted-foreground">—</span>;
  }
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
      Present
    </span>
  );
}

const attendanceDay1Column: ColumnDef<Registration, unknown> = {
  id: "attendanceDay1",
  header: "Day 1 — 19 December 2026",
  accessorFn: (row) =>
    eventDayAttendance(row.attendanceDates ?? []).day1 ? "Present" : "",
  cell: ({ row }) => (
    <AttendanceDayCell
      present={eventDayAttendance(row.original.attendanceDates ?? []).day1}
    />
  ),
};

const attendanceDay2Column: ColumnDef<Registration, unknown> = {
  id: "attendanceDay2",
  header: "Day 2 — 20 December 2026",
  accessorFn: (row) =>
    eventDayAttendance(row.attendanceDates ?? []).day2 ? "Present" : "",
  cell: ({ row }) => (
    <AttendanceDayCell
      present={eventDayAttendance(row.original.attendanceDates ?? []).day2}
    />
  ),
};

const statusColumn: ColumnDef<Registration, unknown> = {
  accessorKey: "status",
  header: "Status",
  cell: ({ row }) =>
    row.original.status ? (
      <StatusChip status={row.original.status} className="whitespace-nowrap" />
    ) : (
      <span className="whitespace-nowrap text-sm">—</span>
    ),
};

export function buildRegistrationColumns(
  kind: RegistrationKind,
  eventTitleById: Map<string, string>
): ColumnDef<Registration, unknown>[] {
  const eventColumn: ColumnDef<Registration, unknown> = {
    id: "eventTitle",
    header: "Event",
    cell: ({ row }) => (
      <span className="line-clamp-2 max-w-[220px] text-sm">
        {eventTitleById.get(row.original.eventId) ?? row.original.eventTitle}
      </span>
    ),
  };

  if (kind === "student") {
    return [
      registeredAtColumn,
      passIdColumn,
      sourceColumn,
      leadSourceColumn,
      leadSubSourceColumn,
      {
        accessorKey: "studentName",
        header: "Student Name",
        cell: ({ row }) => (
          <span className="font-medium whitespace-nowrap">
            {isStudentRegistration(row.original)
              ? row.original.studentName
              : "—"}
          </span>
        ),
      },
      {
        accessorKey: "college",
        header: "School/College",
        cell: ({ row }) => (
          <span className="line-clamp-2 max-w-[200px] text-sm">
            {isStudentRegistration(row.original) ? row.original.college : "—"}
          </span>
        ),
      },
      eventColumn,
      {
        accessorKey: "classLabel",
        header: "Class",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm">
            {isStudentRegistration(row.original)
              ? (canonicalizeClassLabel(row.original.classLabel) || "—")
              : "—"}
          </span>
        ),
      },
      {
        accessorKey: "interestedStream",
        header: "Stream",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm">
            {isStudentRegistration(row.original)
              ? (row.original.interestedStream ?? "—")
              : "—"}
          </span>
        ),
      },
      {
        accessorKey: "board",
        header: "Board",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm">
            {isStudentRegistration(row.original)
              ? (row.original.board ?? "—")
              : "—"}
          </span>
        ),
      },
      {
        id: "seminarInterests",
        header: "Seminar",
        cell: ({ row }) => (
          <span className="line-clamp-2 max-w-[220px] text-sm">
            {formatSeminarInterests(row.original)}
          </span>
        ),
      },
      {
        accessorKey: "city",
        header: "City",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm">
            {isStudentRegistration(row.original) ? row.original.city : "—"}
          </span>
        ),
      },
      {
        accessorKey: "gender",
        header: "Gender",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm">
            {isStudentRegistration(row.original)
              ? (row.original.gender ?? "—")
              : "—"}
          </span>
        ),
      },
      {
        accessorKey: "phone",
        header: "Student Mobile Number",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm">
            {isStudentRegistration(row.original) ? row.original.phone : "—"}
          </span>
        ),
      },
      {
        accessorKey: "email",
        header: "Email Address",
        cell: ({ row }) => (
          <span className="max-w-[200px] truncate text-sm">
            {isStudentRegistration(row.original) ? row.original.email : "—"}
          </span>
        ),
      },
      statusColumn,
      attendanceDay1Column,
      attendanceDay2Column,
    ];
  }

  if (kind === "school") {
    return [
      registeredAtColumn,
      passIdColumn,
      {
        id: "schoolContactName",
        header: "Name",
        cell: ({ row }) => (
          <span className="font-medium whitespace-nowrap">
            {isSchoolRegistration(row.original)
              ? row.original.schoolContactName
              : "—"}
          </span>
        ),
      },
      {
        id: "schoolName",
        header: "School Name",
        cell: ({ row }) => (
          <span className="line-clamp-2 max-w-[220px] text-sm">
            {isSchoolRegistration(row.original) ? row.original.schoolName : "—"}
          </span>
        ),
      },
      eventColumn,
      {
        id: "schoolCity",
        header: "City",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm">
            {isSchoolRegistration(row.original) ? row.original.schoolCity : "—"}
          </span>
        ),
      },
      {
        id: "schoolContactNumber",
        header: "Contact Number",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm">
            {isSchoolRegistration(row.original)
              ? row.original.schoolContactNumber
              : "—"}
          </span>
        ),
      },
      {
        id: "schoolContactEmail",
        header: "Email",
        cell: ({ row }) => (
          <span className="max-w-[200px] truncate text-sm">
            {isSchoolRegistration(row.original)
              ? row.original.schoolContactEmail
              : "—"}
          </span>
        ),
      },
      statusColumn,
    ];
  }

  if (kind === "partner_registration") {
    return [
      registeredAtColumn,
      passIdColumn,
      {
        id: "partnerRegContactName",
        header: "Name",
        cell: ({ row }) => (
          <span className="font-medium whitespace-nowrap">
            {isPartnerRegistrationEntry(row.original)
              ? row.original.partnerRegContactName
              : "—"}
          </span>
        ),
      },
      {
        id: "partnerRegInstitutionName",
        header: "Institution Name",
        cell: ({ row }) => (
          <span className="line-clamp-2 max-w-[220px] text-sm">
            {isPartnerRegistrationEntry(row.original)
              ? row.original.partnerRegInstitutionName
              : "—"}
          </span>
        ),
      },
      eventColumn,
      {
        id: "partnerRegCity",
        header: "City",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm">
            {isPartnerRegistrationEntry(row.original)
              ? row.original.partnerRegCity
              : "—"}
          </span>
        ),
      },
      {
        id: "partnerRegContactNumber",
        header: "Contact Number",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-sm">
            {isPartnerRegistrationEntry(row.original)
              ? row.original.partnerRegContactNumber
              : "—"}
          </span>
        ),
      },
      {
        id: "partnerRegContactEmail",
        header: "Email",
        cell: ({ row }) => (
          <span className="max-w-[200px] truncate text-sm">
            {isPartnerRegistrationEntry(row.original)
              ? row.original.partnerRegContactEmail
              : "—"}
          </span>
        ),
      },
      statusColumn,
    ];
  }

  return [
    registeredAtColumn,
    passIdColumn,
    {
      id: "ambassadorName",
      header: "Name",
      cell: ({ row }) => (
        <span className="font-medium whitespace-nowrap">
          {isStudentAmbassadorRegistration(row.original)
            ? row.original.ambassadorName
            : "—"}
        </span>
      ),
    },
    {
      id: "ambassadorClass",
      header: "Class",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-sm">
          {isStudentAmbassadorRegistration(row.original)
            ? canonicalizeClassLabel(row.original.ambassadorClass) || "—"
            : "—"}
        </span>
      ),
    },
    {
      id: "ambassadorSchoolCollege",
      header: "School/College Name",
      cell: ({ row }) => (
        <span className="line-clamp-2 max-w-[220px] text-sm">
          {isStudentAmbassadorRegistration(row.original)
            ? row.original.ambassadorSchoolCollege
            : "—"}
        </span>
      ),
    },
    eventColumn,
    {
      id: "ambassadorAge",
      header: "Age",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-sm">
          {isStudentAmbassadorRegistration(row.original)
            ? row.original.ambassadorAge
            : "—"}
        </span>
      ),
    },
    {
      id: "ambassadorPhone",
      header: "Number",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-sm">
          {isStudentAmbassadorRegistration(row.original)
            ? row.original.ambassadorPhone
            : "—"}
        </span>
      ),
    },
    {
      id: "ambassadorEmail",
      header: "Email",
      cell: ({ row }) => (
        <span className="max-w-[200px] truncate text-sm">
          {isStudentAmbassadorRegistration(row.original)
            ? row.original.ambassadorEmail
            : "—"}
        </span>
      ),
    },
    statusColumn,
  ];
}

export function exportHeadersForKind(kind: RegistrationKind): string[] {
  switch (kind) {
    case "student":
      return [
        "Registration Date",
        "Pass ID",
        "Lead Medium",
        "Lead Source",
        "Lead Sub-source",
        "Student Name",
        "School/College",
        "Event",
        "Class",
        "Stream",
        "Board",
        "Seminar",
        "City",
        "Gender",
        "Student Mobile Number",
        "Email Address",
        "Status",
      ];
    case "school":
      return [
        "Registration Date",
        "Pass ID",
        "Name",
        "School Name",
        "Event",
        "City",
        "Contact Number",
        "Email",
        "Status",
      ];
    case "partner_registration":
      return [
        "Registration Date",
        "Pass ID",
        "Name",
        "Institution Name",
        "Event",
        "City",
        "Contact Number",
        "Email",
        "Status",
      ];
    case "student_ambassador":
      return [
        "Registration Date",
        "Pass ID",
        "Name",
        "Class",
        "School/College Name",
        "Event",
        "Age",
        "Number",
        "Email",
        "Status",
      ];
  }
}

export function exportRowForKind(
  registration: Registration,
  eventTitleById: Map<string, string>
): string[] {
  const eventTitle =
    eventTitleById.get(registration.eventId) ?? registration.eventTitle;
  const registeredAt = registration.registeredAt
    ? formatDateTime(registration.registeredAt)
    : "";

  const passId = registration.registrationNumber ?? "";
  const status = registration.status ?? "";

  if (isStudentRegistration(registration)) {
    return [
      registeredAt,
      passId,
      registrationSourceLabel(registration.source),
      registration.leadSource?.trim() || "—",
      registration.leadSubSource?.trim() || "—",
      registration.studentName,
      registration.college,
      eventTitle,
      canonicalizeClassLabel(registration.classLabel),
      registration.interestedStream ?? "",
      registration.board ?? "",
      formatSeminarInterests(registration),
      registration.city,
      registration.gender ?? "",
      registration.phone,
      registration.email,
      status,
    ];
  }
  if (isSchoolRegistration(registration)) {
    return [
      registeredAt,
      passId,
      registration.schoolContactName,
      registration.schoolName,
      eventTitle,
      registration.schoolCity,
      registration.schoolContactNumber,
      registration.schoolContactEmail,
      status,
    ];
  }
  if (isPartnerRegistrationEntry(registration)) {
    return [
      registeredAt,
      passId,
      registration.partnerRegContactName,
      registration.partnerRegInstitutionName,
      eventTitle,
      registration.partnerRegCity,
      registration.partnerRegContactNumber,
      registration.partnerRegContactEmail,
      status,
    ];
  }
  if (isStudentAmbassadorRegistration(registration)) {
    return [
      registeredAt,
      passId,
      registration.ambassadorName,
      canonicalizeClassLabel(registration.ambassadorClass),
      registration.ambassadorSchoolCollege,
      eventTitle,
      String(registration.ambassadorAge),
      registration.ambassadorPhone,
      registration.ambassadorEmail,
      status,
    ];
  }
  return [];
}

export function registrationMatchesSearch(
  registration: Registration,
  query: string,
  eventTitleById?: Map<string, string>
): boolean {
  const eventTitle =
    eventTitleById?.get(registration.eventId) ?? registration.eventTitle ?? "";
  const haystack: string[] = [
    getRegistrationDisplayName(registration),
    registration.registrationNumber ?? "",
    registration.status ?? "",
    isStudentRegistration(registration)
      ? registrationSourceSearchText(registration.source)
      : "",
    eventTitle,
  ];

  if (isStudentRegistration(registration)) {
    haystack.push(
      registration.leadSource ?? "",
      registration.leadSubSource ?? "",
      registration.email,
      registration.phone,
      registration.parentPhone ?? "",
      registration.college,
      canonicalizeClassLabel(registration.classLabel),
      registration.interestedStream ?? "",
      registration.board ?? "",
      formatSeminarInterests(registration),
      getPrimarySeminar(registration),
      registration.city,
      registration.state ?? "",
      registration.gender ?? ""
    );
  } else if (isSchoolRegistration(registration)) {
    haystack.push(
      registration.schoolName,
      registration.schoolCity,
      registration.schoolContactNumber,
      registration.schoolContactEmail
    );
  } else if (isPartnerRegistrationEntry(registration)) {
    haystack.push(
      registration.partnerRegInstitutionName,
      registration.partnerRegCity,
      registration.partnerRegContactNumber,
      registration.partnerRegContactEmail
    );
  } else if (isStudentAmbassadorRegistration(registration)) {
    haystack.push(
      canonicalizeClassLabel(registration.ambassadorClass),
      registration.ambassadorSchoolCollege,
      String(registration.ambassadorAge),
      registration.ambassadorPhone,
      registration.ambassadorEmail
    );
  }

  return haystack.some((value) => value.toLowerCase().includes(query));
}
