import { NextResponse } from "next/server";

import { BENGALURU_2026_EVENT_ID } from "@/lib/partner-stall-fabrication";
import { requireAdminUser } from "@/lib/server/admin-auth";
import {
  buildStallCommunicationComposerDraft,
  sendStallAllocationCommunication,
} from "@/lib/server/partner-stall-communication-service";
import { getPartnerByIdForApi } from "@/lib/server/partner-service";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const { id } = await context.params;
  const partner = await getPartnerByIdForApi(id);
  if (!partner) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const url = new URL(request.url);
  const eventId = url.searchParams.get("eventId")?.trim() || BENGALURU_2026_EVENT_ID;
  const draft = await buildStallCommunicationComposerDraft({ partner, eventId });
  if (!draft.ok) {
    return NextResponse.json({ error: draft.error }, { status: 400 });
  }
  return NextResponse.json({ eventId, ...draft });
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const { id } = await context.params;
  const partner = await getPartnerByIdForApi(id);
  if (!partner) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as {
    eventId?: string;
    subject?: string;
    html?: string;
    text?: string;
    recipients?: string;
    allocationFingerprint?: string;
    partnerUpdatedAt?: string;
    sendIdempotencyKey?: string;
  } | null;

  if (
    !body?.subject?.trim() ||
    !body.html?.trim() ||
    !body.recipients?.trim() ||
    !body.allocationFingerprint?.trim() ||
    !body.partnerUpdatedAt?.trim() ||
    !body.sendIdempotencyKey?.trim()
  ) {
    return NextResponse.json(
      {
        error:
          "Subject, recipients, allocation snapshot, send idempotency key, and email HTML are required.",
      },
      { status: 400 }
    );
  }

  const result = await sendStallAllocationCommunication({
    partner,
    eventId: body.eventId?.trim() || BENGALURU_2026_EVENT_ID,
    subject: body.subject,
    html: body.html,
    text: body.text,
    recipients: body.recipients,
    allocationFingerprint: body.allocationFingerprint,
    partnerUpdatedAt: body.partnerUpdatedAt,
    sendIdempotencyKey: body.sendIdempotencyKey,
  });

  if (!result.ok) {
    const status = result.error.includes("changed since") ? 409 : 400;
    return NextResponse.json({ error: result.error }, { status });
  }
  return NextResponse.json({
    ok: true,
    messageId: result.messageId,
    deduplicated: result.deduplicated === true,
    historyPersisted: result.historyPersisted !== false,
    warning: result.warning,
  });
}