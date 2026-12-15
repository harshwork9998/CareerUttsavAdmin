import { NextResponse } from "next/server";

import { toPublicPartner } from "@/lib/partner-credentials";
import { requireAdminUser } from "@/lib/server/admin-auth";
import { uploadAdminPartnerFile } from "@/lib/server/admin-partner-file-upload";
import { isPortalStorageDocumentKind } from "@/lib/server/partner-portal-document-upload";
import { getPartnerByIdForApi } from "@/lib/server/partner-service";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string; kind: string }> };

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const { id, kind } = await context.params;
  if (!isPortalStorageDocumentKind(kind)) {
    return NextResponse.json({ error: "Invalid kind" }, { status: 400 });
  }

  const partner = await getPartnerByIdForApi(id);
  if (!partner) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  }

  const result = await uploadAdminPartnerFile({
    partner,
    kind,
    fileName: file.name,
    mimeType: file.type,
    body: Buffer.from(await file.arrayBuffer()),
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(toPublicPartner(result.partner));
}
