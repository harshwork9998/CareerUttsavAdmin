import { NextResponse } from "next/server";

import { canRegisterOnSpot } from "@/lib/access-control";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { normalizeIndianMobileInput } from "@/lib/indian-mobile";
import { getAuthenticatedAdminUser } from "@/lib/server/admin-auth";
import { findPrismaStudentByPhone } from "@/lib/server/registration-prisma-store";
import { isStudentRegistration } from "@/lib/registration-kinds";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getAuthenticatedAdminUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canRegisterOnSpot(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const url = new URL(request.url);
  const eventId = url.searchParams.get("eventId")?.trim() || CURRENT_EVENT_ID;
  const phone = normalizeIndianMobileInput(url.searchParams.get("phone") ?? "");
  if (!phone) return NextResponse.json({ duplicate: false });
  const found = await findPrismaStudentByPhone({ eventId, phone });
  if (!found || !isStudentRegistration(found)) {
    return NextResponse.json({ duplicate: false });
  }
  return NextResponse.json({
    duplicate: true,
    registration: {
      studentName: found.studentName,
      registrationNumber: found.registrationNumber,
      college: found.college,
      phone: found.phone,
    },
  });
}
