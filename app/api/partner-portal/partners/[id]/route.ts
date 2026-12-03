import { NextResponse } from "next/server";

import {
  findSubmittedPortalDocument,
  isStorageBackedPortalDocument,
} from "@/lib/partner-portal-document";
import {
  applyMeaningfulPartnerActivity,
  notifyReadinessTransition,
  notifySpeakerReceived,
} from "@/lib/server/partner-communication-service";
import { removePortalStorageObject } from "@/lib/server/partner-portal-storage";
import { toPartnerPortalPartnerDto } from "@/lib/server/partner-portal-dto";
import { portalSpeakerRowsError } from "@/lib/seminar-allocation";
import { validatePartnerPortalContent } from "@/lib/server/partner-portal-content";
import { parsePartnerPortalPatch } from "@/lib/server/partner-portal-patch";
import { requirePartnerPortalServiceAuth } from "@/lib/server/partner-portal-service-auth";
import { listEventsForApi } from "@/lib/server/event-service";
import {
  getPartnerByIdForApi,
  getPartnerPortalDtoForApi,
  updatePartnerForApi,
} from "@/lib/server/partner-service";
import { logPortalPerf } from "@/lib/server/portal-perf-log";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** Scoped Partner Portal DTO for a single activated partner. */
export async function GET(request: Request, context: RouteContext) {
  const startedAt = performance.now();
  const authError = requirePartnerPortalServiceAuth(request);
  if (authError) return authError;

  const { id } = await context.params;
  const dto = await getPartnerPortalDtoForApi(id);
  if (!dto) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  logPortalPerf("partner-portal-get", startedAt, { partnerId: id });
  return NextResponse.json(dto);
}

/** Partner Portal sync — allowlisted portal-owned fields only. */
export async function PATCH(request: Request, context: RouteContext) {
  const authError = requirePartnerPortalServiceAuth(request);
  if (authError) return authError;

  const { id } = await context.params;
  const before = await getPartnerByIdForApi(id);
  const body = await request.json().catch(() => null);
  const parsed = parsePartnerPortalPatch(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const contentError = validatePartnerPortalContent(parsed.patch);
  if (contentError) {
    return NextResponse.json({ error: contentError }, { status: 400 });
  }

  if (before && Array.isArray(parsed.patch.portalSeminarSpeakers)) {
    const events = await listEventsForApi();
    const speakerError = portalSpeakerRowsError({
      existingSpeakers: before.portalSeminarSpeakers,
      nextSpeakers: parsed.patch.portalSeminarSpeakers,
      assignments: before.seminarSlotAssignments,
      eventIds: before.eventIds,
      partnershipEventIds: (before.eventPartnerships ?? []).map(
        (partnership) => partnership.eventId
      ),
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

  const result = await updatePartnerForApi(id, parsed.patch);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  let partner = result.partner;
  if (before && Array.isArray(parsed.patch.portalDocuments)) {
    const beforeAd = findSubmittedPortalDocument(before.portalDocuments, "ad_creative");
    const afterAd = findSubmittedPortalDocument(partner.portalDocuments, "ad_creative");
    if (
      beforeAd &&
      isStorageBackedPortalDocument(beforeAd) &&
      (!afterAd ||
        afterAd.storagePath !== beforeAd.storagePath ||
        afterAd.storageBucket !== beforeAd.storageBucket)
    ) {
      await removePortalStorageObject(
        beforeAd.storageBucket!,
        beforeAd.storagePath!
      );
    }
  }
  if (before) {
    try {
      partner = await applyMeaningfulPartnerActivity(before, partner);
      await notifySpeakerReceived(before, partner);
      await notifyReadinessTransition(before, partner);
    } catch (error) {
      console.info("[partner-communication]", {
        partnerId: partner.id,
        outcome: "unknown",
        error: error instanceof Error ? error.message : "Partner communication failed",
      });
    }
  }

  return NextResponse.json(toPartnerPortalPartnerDto(partner));
}
