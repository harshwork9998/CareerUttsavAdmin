import { NextResponse } from "next/server";

import { requireAdminUser } from "@/lib/server/admin-auth";
import { readBulkRegistrationForm } from "@/lib/server/bulk-registration-request";
import { previewBulkRegistration } from "@/lib/server/bulk-registration-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const form = await readBulkRegistrationForm(request);
  if (!form.ok) {
    return NextResponse.json({ error: form.error }, { status: form.status });
  }

  const result = await previewBulkRegistration(form);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.preview, {
    headers: { "Cache-Control": "no-store" },
  });
}
