import { generateId } from "@/lib/utils";
import { validateIndianMobileOnWrite } from "@/lib/indian-mobile";
import {
  createPartnerApi,
  deletePartnerApi,
  fetchAllPartners,
  fetchPartnerById,
  partnerPortalAccessApi,
  updatePartnerApi,
} from "@/lib/partners-api-client";
import {
  createSpocApi,
  deleteSpocApi,
  fetchAllSpocs,
  updateSpocApi,
} from "@/lib/spocs-api-client";
import {
  createEventApi,
  deleteEventApi,
  fetchAllEvents,
  fetchEventById,
  updateEventApi,
} from "@/lib/events-api-client";
import {
  mockUniversities,
  mockDashboardData,
} from "@/lib/mock-data";
import {
  checkInRegistrationApi,
  createRegistrationApi,
  deleteRegistrationApi,
  dismissPartialRegistration,
  fetchAllRegistrations,
  fetchPartialRegistrations,
  patchPartialRegistrationRemarks,
  fetchRegistrationById,
  updateRegistrationApi,
} from "@/lib/registrations-api-client";
import {
  createUserApi,
  deleteUserApi,
  fetchAllUsers,
  reviewUserApi,
  updateUserApi,
} from "@/lib/users-api-client";
import type { CreateRegistrationInput } from "@/lib/registration-validation";
import type { RegistrationTrendSeries } from "@/lib/registration-time-series";
import {
  fetchAllSeminarRosters,
  removeSeminarPanelistSeatApi,
  removeSeminarModeratorApi,
  saveSeminarPanelistSeatApi,
  saveSeminarModeratorApi,
  upsertSeminarRosterApi,
} from "@/lib/seminar-rosters-api-client";
import { buildDashboardData } from "@/lib/build-dashboard-data";
import type {
  Event,
  Registration,
  University,
  Partner,
  Spoc,
  SeminarSessionRoster,
  User,
  DashboardData,
  SeminarBroadcastRequest,
  SeminarBroadcastResult,
} from "@/types";

async function simulate<T>(data: T | Promise<T>): Promise<T> {
  // Keep the helper for call-site compatibility, but do not add artificial lag.
  return await data;
}

async function getResolvedRegistrations(): Promise<Registration[]> {
  return fetchAllRegistrations();
}

export const eventsService = {
  getAll: () => simulate(fetchAllEvents()),
  getById: (id: string) => simulate(fetchEventById(id)),
  create: (event: Omit<Event, "id" | "createdAt" | "updatedAt">) => {
    const city = event.city?.trim() ?? "";
    if (city.length < 2) {
      return Promise.reject(new Error("Event city is required (at least 2 characters)"));
    }
    return simulate(createEventApi({ ...event, city }));
  },
  update: (id: string, data: Partial<Event>) => {
    if (data.city !== undefined && data.city.trim().length < 2) {
      return Promise.reject(
        new Error("Event city is required (at least 2 characters)")
      );
    }
    return simulate(updateEventApi(id, data));
  },
  delete: (id: string) => simulate(deleteEventApi(id)),
};

export const registrationsService = {
  getAll: () => simulate(fetchAllRegistrations()),
  getPartial: () => simulate(fetchPartialRegistrations()),
  getById: (id: string) => simulate(fetchRegistrationById(id)),
  getByEvent: async (eventId: string) =>
    simulate(
      (await fetchAllRegistrations()).filter(
        (registration) => registration.eventId === eventId
      )
    ),
  create: (data: CreateRegistrationInput) =>
    simulate(createRegistrationApi(data)),
  update: (id: string, data: Partial<Registration>) =>
    simulate(updateRegistrationApi(id, data)),
  delete: (id: string) => simulate(deleteRegistrationApi(id)),
  savePartialRemarks: (consolidationKey: string, remarks: string) =>
    simulate(patchPartialRegistrationRemarks(consolidationKey, remarks)),
  dismissPartial: (consolidationKey: string) =>
    simulate(dismissPartialRegistration(consolidationKey)),
  checkIn: (body: {
    eventId: string;
    qrPayload?: string;
    registrationNumber?: string;
    registrationId?: string;
  }) => simulate(checkInRegistrationApi(body)),
};

export const universitiesService = {
  getAll: () => simulate([...mockUniversities]),
  getById: (id: string) => simulate(mockUniversities.find((u) => u.id === id) ?? null),
  getByEvent: (eventId: string) =>
    simulate(mockUniversities.filter((u) => u.eventIds.includes(eventId))),
  update: (id: string, data: Partial<University>) => {
    const existing = mockUniversities.find((u) => u.id === id);
    if (!existing) {
      return simulate(null as unknown as University);
    }
    if (data.contactPhone !== undefined) {
      const phone = validateIndianMobileOnWrite(
        data.contactPhone,
        existing.contactPhone,
        { required: false, label: "University contact mobile" }
      );
      if (!phone.ok) {
        return Promise.reject(new Error(phone.error));
      }
      data = { ...data, contactPhone: phone.value };
    }
    return simulate({ ...existing, ...data });
  },
};

export const partnersService = {
  getAll: async () => simulate(await fetchAllPartners()),
  getById: async (id: string) => simulate(await fetchPartnerById(id)),
  getByEvent: async (eventId: string) =>
    simulate((await fetchAllPartners()).filter((p) => p.eventIds.includes(eventId))),
  create: async (partner: Omit<Partner, "id" | "createdAt" | "updatedAt">) =>
    simulate(await createPartnerApi(partner)),
  update: async (id: string, data: Partial<Partner>) =>
    simulate(await updatePartnerApi(id, data)),
  portalAccess: async (id: string, body: Record<string, unknown>) =>
    simulate(await partnerPortalAccessApi(id, body)),
  delete: async (id: string) => simulate(await deletePartnerApi(id)),
};

export const spocsService = {
  getAll: async () => simulate(await fetchAllSpocs()),
  create: async (
    data: Pick<Spoc, "name" | "organization" | "phone" | "email">
  ) => simulate(await createSpocApi(data)),
  update: async (
    id: string,
    data: Partial<Pick<Spoc, "name" | "organization" | "phone" | "email">>
  ) => simulate(await updateSpocApi(id, data)),
  delete: async (id: string) => simulate(await deleteSpocApi(id)),
};

export const seminarsService = {
  getRosters: () => simulate(fetchAllSeminarRosters()),
  getRosterBySeminarId: async (seminarId: string, eventId?: string) =>
    simulate(
      (await fetchAllSeminarRosters()).find((roster) =>
        eventId
          ? roster.seminarId === seminarId && roster.eventId === eventId
          : roster.seminarId === seminarId
      ) ?? null
    ),
  upsertRoster: (roster: SeminarSessionRoster, ifMatchUpdatedAt?: string) =>
    simulate(upsertSeminarRosterApi(roster, ifMatchUpdatedAt)),
  savePanelistSeat: (input: {
    eventId: string;
    seminarId: string;
    seatIndex: number;
    speaker: SeminarSessionRoster["panelists"][number];
    ifMatchUpdatedAt?: string;
  }) => simulate(saveSeminarPanelistSeatApi(input)),
  removePanelistSeat: (input: {
    eventId: string;
    seminarId: string;
    seatIndex: number;
    ifMatchUpdatedAt?: string;
  }) => simulate(removeSeminarPanelistSeatApi(input)),
  saveModerator: (input: {
    eventId: string;
    seminarId: string;
    moderator: SeminarSessionRoster["moderator"];
    ifMatchUpdatedAt?: string;
  }) => simulate(saveSeminarModeratorApi(input)),
  removeModerator: (input: {
    eventId: string;
    seminarId: string;
    ifMatchUpdatedAt?: string;
  }) => simulate(removeSeminarModeratorApi(input)),
};

export const usersService = {
  getAll: () => simulate(fetchAllUsers()),
  getById: async (id: string) =>
    simulate((await fetchAllUsers()).find((u) => u.id === id) ?? null),
  create: (user: Omit<User, "id" | "createdAt" | "updatedAt">) =>
    simulate(createUserApi(user)),
  update: (id: string, data: Partial<User>) =>
    simulate(updateUserApi(id, data)),
  review: (
    id: string,
    payload: { action: "approve" | "reject"; role?: "user" | "superuser" }
  ) => simulate(reviewUserApi(id, payload)),
  delete: (id: string) => simulate(deleteUserApi(id)),
};

export const dashboardService = {
  getData: async () => {
    const [registrations, events, partners] = await Promise.all([
      getResolvedRegistrations(),
      fetchAllEvents(),
      fetchAllPartners(),
    ]);
    return simulate(
      buildDashboardData(
        mockDashboardData,
        registrations,
        events,
        partners
      )
    );
  },
  getRegistrationTrend: async (input: {
    from: string;
    to: string;
    city?: string | "all";
  }) => {
    const params = new URLSearchParams({
      from: input.from,
      to: input.to,
      city: input.city ?? "all",
    });
    const res = await fetch(
      `/api/dashboard/registration-trend?${params.toString()}`,
      { cache: "no-store" }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(
        typeof err.error === "string"
          ? err.error
          : `Could not load registration trend (${res.status})`
      );
    }
    return res.json() as Promise<RegistrationTrendSeries>;
  },
};

export const messagingService = {
  /** Demo only — counts recipients; does not deliver email/WhatsApp. */
  sendSeminarBroadcast: (payload: SeminarBroadcastRequest) => {
    const sent = payload.recipientIds.length;
    const result: SeminarBroadcastResult = {
      channel: payload.channel,
      sent,
      failed: 0,
      batchId: `demo-${generateId()}`,
    };
    return simulate(result);
  },
};
