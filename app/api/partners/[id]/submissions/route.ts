import { NextResponse } from "next/server";

import { collectRepresentativeSubmission } from "@/lib/representative-submission";
import { portalSpeakerRowsError } from "@/lib/seminar-allocation";
import { requireAdminUser } from "@/lib/server/admin-auth";
import { listEventsForApi } from "@/lib/server/event-service";
import { toPublicPartner } from "@/lib/partner-credentials";
import { resolveEventPartnerships } from "@/lib/partner-event-config";
import { validatePartnerPortalContent } from "@/lib/server/partner-portal-content";
import {
  writePartnerPortalSubmission,
  type PortalSubmissionMutation,
} from "@/lib/server/partner-portal-submission-write";
import { getPartnerByIdForApi } from "@/lib/server/partner-service";
import type { Partner } from "@/types";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function mutationFromBody(body: unknown): PortalSubmissionMutation | null {
  if (!body || typeof body !== "object") return null;
  const record = body as {
    op?: string;
    field?: string;
    value?: unknown;
    document?: Extract<PortalSubmissionMutation, { op: "upsert_document" }>["document"];
    kind?: Extract<PortalSubmissionMutation, { op: "remove_document" }>["kind"];
    row?: Record<string, unknown>;
  };
  if (
    record.op === "set_field" &&
    (record.field === "portalFasciaName" ||
      record.field === "portalWebsiteUrl" ||
      record.field === "portalSmsContent")
  ) {
    return {
      op: "set_field",
      field: record.field,
      value: String(record.value ?? ""),
    };
  }
  if (record.op === "upsert_document" && record.document) {
    return { op: "upsert_document", document: record.document };
  }
  if (record.op === "remove_document" && record.kind) {
    return { op: "remove_document", kind: record.kind };
  }
  if (record.op === "upsert_speakers" && record.row) {
    return {
      op: "upsert_speakers",
      row: record.row as unknown as Extract<
        PortalSubmissionMutation,
        { op: "upsert_speakers" }
      >["row"],
    };
  }
  if (record.op === "upsert_representatives" && record.row) {
    return {
      op: "upsert_representatives",
      row: record.row as unknown as Extract<
        PortalSubmissionMutation,
        { op: "upsert_representatives" }
      >["row"],
    };
  }
  return null;
}

function patchForValidation(mutation: PortalSubmissionMutation): Partial<Partner> {
  if (mutation.op === "set_field") return { [mutation.field]: mutation.value };
  if (mutation.op === "upsert_document") return { portalDocuments: [mutation.document] };
  if (mutation.op === "upsert_speakers") return { portalSeminarSpeakers: [mutation.row] };
  if (mutation.op === "upsert_representatives") return { portalRepresentatives: [mutation.row] };
  return {};
}

function representativeMutationError(
  partner: Partner,
  mutation: PortalSubmissionMutation
): string | null {
  if (mutation.op !== "upsert_representatives") return null;
  const eventId = mutation.row.eventId?.trim();
  if (!eventId) return "Choose an event for these representatives.";
  const partnership = resolveEventPartnerships(partner).find(
    (row) => row.eventId === eventId
  );
  const allocation = Math.max(0, Math.floor(partnership?.representativeSlotCount ?? 0));
  const collected = collectRepresentativeSubmission(
    mutation.row.representatives ?? [],
    allocation
  );
  if (!collected.ok) return collected.error;
  mutation.row.representatives = collected.representatives;
  mutation.row.count = collected.representatives.length;
  mutation.row.eventId = eventId;
  return null;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAdminUser();
  if (auth instanceof NextResponse) return auth;

  const { id } = await context.params;
  const partner = await getPartnerByIdForApi(id);
  if (!partner) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const mutation = mutationFromBody(await request.json().catch(() => null));
  if (!mutation) {
    return NextResponse.json({ error: "Invalid submission" }, { status: 400 });
  }

  const representativeError = representativeMutationError(partner, mutation);
  if (representativeError) {
    return NextResponse.json({ error: representativeError }, { status: 400 });
  }
  if (mutation.op === "upsert_speakers") {
    const events = await listEventsForApi();
    const speakerError = portalSpeakerRowsError({
      existingSpeakers: partner.portalSeminarSpeakers,
      nextSpeakers: [mutation.row],
      assignments: partner.seminarSlotAssignments,
      eventIds: partner.eventIds,
      partnershipEventIds: (partner.eventPartnerships ?? []).map((row) => row.eventId),
      seminars: events.flatMap((event) =>
        (event.seminars ?? []).map((seminar) => ({
          id: seminar.id,
          eventId: event.id,
        }))
      ),
    });
    if (speakerError) {
      return NextResponse.json({ error: speakerError }, { status: 400 });
    }
  }

  const contentError = validatePartnerPortalContent(patchForValidation(mutation));
  if (contentError) {
    return NextResponse.json({ error: contentError }, { status: 400 });
  }

  const saved = await writePartnerPortalSubmission(id, mutation);
  if (!saved.ok) {
    return NextResponse.json({ error: saved.error }, { status: saved.status });
  }
  return NextResponse.json(toPublicPartner(saved.partner));
}
