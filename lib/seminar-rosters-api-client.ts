import type { SeminarSessionRoster } from "@/types";

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      typeof err.error === "string" ? err.error : `Request failed (${res.status})`
    );
  }
  return res.json() as Promise<T>;
}

export async function fetchAllSeminarRosters(): Promise<SeminarSessionRoster[]> {
  const res = await fetch("/api/seminar-rosters", { cache: "no-store" });
  return parseJson<SeminarSessionRoster[]>(res);
}

export async function upsertSeminarRosterApi(
  roster: SeminarSessionRoster,
  ifMatchUpdatedAt?: string
): Promise<SeminarSessionRoster> {
  const res = await fetch("/api/seminar-rosters", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...roster, ifMatchUpdatedAt }),
  });
  return parseJson<SeminarSessionRoster>(res);
}

export async function saveSeminarPanelistSeatApi(input: {
  eventId: string;
  seminarId: string;
  seatIndex: number;
  speaker: SeminarSessionRoster["panelists"][number];
  ifMatchUpdatedAt?: string;
}): Promise<SeminarSessionRoster> {
  const res = await fetch("/api/seminar-rosters/panelist-seat", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson<SeminarSessionRoster>(res);
}

export async function removeSeminarPanelistSeatApi(input: {
  eventId: string;
  seminarId: string;
  seatIndex: number;
  ifMatchUpdatedAt?: string;
}): Promise<SeminarSessionRoster> {
  const res = await fetch("/api/seminar-rosters/panelist-seat", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson<SeminarSessionRoster>(res);
}

export async function saveSeminarModeratorApi(input: {
  eventId: string;
  seminarId: string;
  moderator: SeminarSessionRoster["moderator"];
  ifMatchUpdatedAt?: string;
}): Promise<SeminarSessionRoster> {
  const res = await fetch("/api/seminar-rosters/moderator", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson<SeminarSessionRoster>(res);
}

export async function removeSeminarModeratorApi(input: {
  eventId: string;
  seminarId: string;
  ifMatchUpdatedAt?: string;
}): Promise<SeminarSessionRoster> {
  const res = await fetch("/api/seminar-rosters/moderator", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson<SeminarSessionRoster>(res);
}
