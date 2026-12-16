import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import { readBulkRegistrationForm } from "@/lib/server/bulk-registration-request";
import {
  listBulkImportHistory,
  startBulkImport,
} from "@/lib/server/bulk-registration-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const eventId = new URL(request.url).searchParams.get("eventId") ?? undefined;
  const history = await listBulkImportHistory(eventId || undefined);
  return NextResponse.json(history, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const form = await readBulkRegistrationForm(request);
  if (!form.ok) {
    return NextResponse.json({ error: form.error }, { status: form.status });
  }

  const result = await startBulkImport({ ...form, createdById: auth.user.id });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.progress, { headers: { "Cache-Control": "no-store" } });
}
