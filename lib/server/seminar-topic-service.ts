import { listEventsForApi } from "@/lib/server/event-service";
import { logPortalPerf } from "@/lib/server/portal-perf-log";
import { listSeminarRostersForApi } from "@/lib/server/seminar-roster-service";
import { notifyConfirmedSeminarCommunications } from "@/lib/server/partner-communication-service";
import {
  getPartnerByIdForApi,
  listPartnersForSeminarOccupancyForApi,
  updatePartnerForApi,
  type PartnerWriteResult,
} from "@/lib/server/partner-service";
import {
  buildPartnerSeminarTopicCatalog,
  planPartnerSeminarTopicWrite,
  readSeminarTopicSelection,
  type PartnerSeminarTopicCatalog,
} from "@/lib/seminar-topic-selection";

export type SeminarTopicCatalogResult =
  | { ok: true; catalog: PartnerSeminarTopicCatalog }
  | { ok: false; status: number; error: string };

type SeminarTopicSharedContext = {
  events: Awaited<ReturnType<typeof listEventsForApi>>;
  partners: Awaited<ReturnType<typeof listPartnersForSeminarOccupancyForApi>>;
  rosters: Awaited<ReturnType<typeof listSeminarRostersForApi>>;
};

async function loadSeminarTopicSharedContext(): Promise<SeminarTopicSharedContext> {
  const [events, partners, rosters] = await Promise.all([
    listEventsForApi(),
    listPartnersForSeminarOccupancyForApi(),
    listSeminarRostersForApi(),
  ]);
  return { events, partners, rosters };
}

function catalogForPartner(
  partner: NonNullable<Awaited<ReturnType<typeof getPartnerByIdForApi>>>,
  ctx: SeminarTopicSharedContext
): PartnerSeminarTopicCatalog {
  return buildPartnerSeminarTopicCatalog({
    partner,
    events: ctx.events,
    partners: ctx.partners,
    rosters: ctx.rosters,
  });
}

async function catalogFor(partnerId: string): Promise<SeminarTopicCatalogResult> {
  const startedAt = performance.now();
  const partner = await getPartnerByIdForApi(partnerId);
  if (!partner) return { ok: false, status: 404, error: "Not found" };
  const ctx = await loadSeminarTopicSharedContext();
  logPortalPerf("seminar-topic-catalog", startedAt, { partnerId });
  return {
    ok: true,
    catalog: catalogForPartner(partner, ctx),
  };
}

export async function getPartnerSeminarTopicCatalog(
  partnerId: string
): Promise<SeminarTopicCatalogResult> {
  return catalogFor(partnerId);
}

export async function savePartnerSeminarTopics(
  partnerId: string,
  body: unknown
): Promise<SeminarTopicCatalogResult> {
  const startedAt = performance.now();
  const parsed = readSeminarTopicSelection(body);
  if (!parsed.ok) return parsed;

  const partner = await getPartnerByIdForApi(partnerId);
  if (!partner) return { ok: false, status: 404, error: "Not found" };
  const ctx = await loadSeminarTopicSharedContext();
  const planned = planPartnerSeminarTopicWrite({
    partner,
    events: ctx.events,
    partners: ctx.partners,
    rosters: ctx.rosters,
    topics: parsed.topics,
    confirm: parsed.confirm,
  });
  if (!planned.ok) return planned;

  const saved: PartnerWriteResult = await updatePartnerForApi(partnerId, {
    seminarSlotAssignments: planned.assignments,
    seminarSlotsConfirmedAt: planned.seminarSlotsConfirmedAt,
  });
  if (!saved.ok) return saved;

  if (parsed.confirm) {
    try {
      await notifyConfirmedSeminarCommunications(saved.partner, { events: ctx.events });
    } catch (error) {
      console.info("[partner-communication]", {
        partnerId,
        outcome: "unknown",
        error: error instanceof Error ? error.message : "Seminar communication failed",
      });
    }
  }

  const partnersAfterSave = await listPartnersForSeminarOccupancyForApi();
  logPortalPerf("seminar-topic-save", startedAt, { partnerId });
  return {
    ok: true,
    catalog: catalogForPartner(saved.partner, {
      ...ctx,
      partners: partnersAfterSave,
    }),
  };
}