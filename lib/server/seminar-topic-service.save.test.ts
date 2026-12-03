import { beforeEach, describe, expect, it, vi } from "vitest";

const listPartnersForSeminarOccupancyForApi = vi.fn();
const updatePartnerForApi = vi.fn();
const getPartnerByIdForApi = vi.fn();

vi.mock("@/lib/server/partner-service", () => ({
  getPartnerByIdForApi: (...args: unknown[]) => getPartnerByIdForApi(...args),
  listPartnersForSeminarOccupancyForApi: (...args: unknown[]) =>
    listPartnersForSeminarOccupancyForApi(...args),
  updatePartnerForApi: (...args: unknown[]) => updatePartnerForApi(...args),
}));

vi.mock("@/lib/server/event-service", () => ({
  listEventsForApi: vi.fn(async () => [
    {
      id: "evt-1",
      seminars: [{ id: "sem-a", panelistSlots: 2 }],
    },
  ]),
}));

vi.mock("@/lib/server/seminar-roster-service", () => ({
  listSeminarRostersForApi: vi.fn(async () => []),
}));

vi.mock("@/lib/server/partner-communication-service", () => ({
  notifyConfirmedSeminarCommunications: vi.fn(),
}));

import { savePartnerSeminarTopics } from "@/lib/server/seminar-topic-service";

describe("savePartnerSeminarTopics occupancy refresh", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listPartnersForSeminarOccupancyForApi
      .mockResolvedValueOnce([
        {
          id: "partner-a",
          name: "A",
          seminarSlotAssignments: [],
          eventPartnerships: [{ eventId: "evt-1", seminarSlotCount: 1 }],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ])
      .mockResolvedValueOnce([
        {
          id: "partner-a",
          name: "A",
          seminarSlotAssignments: [
            {
              eventId: "evt-1",
              seminarId: "sem-a",
              slots: 1,
              confirmedAt: null,
            },
          ],
          eventPartnerships: [{ eventId: "evt-1", seminarSlotCount: 1 }],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-02T00:00:00.000Z",
        },
      ]);

    getPartnerByIdForApi.mockResolvedValue({
      id: "partner-a",
      name: "A",
      eventPartnerships: [{ eventId: "evt-1", seminarSlotCount: 1 }],
      seminarSlotAssignments: [],
    });

    updatePartnerForApi.mockResolvedValue({
      ok: true,
      partner: {
        id: "partner-a",
        name: "A",
        eventPartnerships: [{ eventId: "evt-1", seminarSlotCount: 1 }],
        seminarSlotAssignments: [
          {
            eventId: "evt-1",
            seminarId: "sem-a",
            slots: 1,
            confirmedAt: null,
          },
        ],
      },
    });
  });

  it("reloads slim partner occupancy after persisting assignments", async () => {
    const result = await savePartnerSeminarTopics("partner-a", {
      topics: [{ eventId: "evt-1", seminarId: "sem-a" }],
      confirm: false,
    });
    expect(result.ok).toBe(true);
    expect(listPartnersForSeminarOccupancyForApi).toHaveBeenCalledTimes(2);
  });
});