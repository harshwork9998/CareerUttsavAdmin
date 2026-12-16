import { NextResponse } from "next/server";

import { rankGateSearchMatches } from "@/lib/gate/registration-search";
import { normalizeIndianMobileInput } from "@/lib/indian-mobile";
import { attendanceDateForStorage, istCalendarDate } from "@/lib/registration-attendance";
import { requireRegistrationCheckInUser } from "@/lib/server/admin-auth";
import { prisma } from "@/lib/server/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireRegistrationCheckInUser();
  if (auth instanceof NextResponse) return auth;
  const url = new URL(request.url);
  const eventId = (url.searchParams.get("eventId") ?? "").trim();
  const query = (url.searchParams.get("q") ?? "").trim();
  if (!eventId) return NextResponse.json({ error: "Choose an event" }, { status: 400 });
  const mobile = normalizeIndianMobileInput(query);
  if (query.length < 2 && !mobile) return NextResponse.json({ matches: [] });
  const today = attendanceDateForStorage(istCalendarDate(new Date()));
  const rows = await prisma.registration.findMany({
    where: {
      eventId,
      kind: "student",
      OR: [
        ...(mobile ? [{ phoneLast10: mobile }] : []),
        { registrationNumber: { contains: query, mode: "insensitive" } },
        { studentName: { contains: query, mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      studentName: true,
      registrationNumber: true,
      phone: true,
      college: true,
      classLabel: true,
      status: true,
      attendances: {
        where: { attendanceDate: today },
        select: { id: true },
        take: 1,
      },
    },
    take: 40,
  });
  const matches = rankGateSearchMatches(
    query,
    rows.map((row) => ({
      id: row.id,
      studentName: row.studentName ?? "",
      registrationNumber: row.registrationNumber,
      phone: row.phone ?? "",
      college: row.college ?? "",
      classLabel: row.classLabel ?? "",
      status: row.status,
      checkedInToday: row.attendances.length > 0,
    }))
  );
  return NextResponse.json({ matches });
}
