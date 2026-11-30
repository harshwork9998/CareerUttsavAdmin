"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { EventCheckInScanner } from "@/features/events/event-check-in-scanner";
import { useAuthStore } from "@/store/auth-store";
import { Button } from "@/components/ui/button";

type CheckInEvent = { id: string; title: string };

async function loadCheckInEvents(): Promise<CheckInEvent[]> {
  const response = await fetch("/api/registrations/check-in/events", {
    headers: { "Cache-Control": "no-store" },
  });
  if (!response.ok) {
    throw new Error("Unable to load events");
  }
  const body = (await response.json()) as { events?: CheckInEvent[] };
  return body.events ?? [];
}

export function GateCheckInPage() {
  const router = useRouter();
  const logout = useAuthStore((state) => state.logout);
  const eventsQuery = useQuery({
    queryKey: ["check-in-events"],
    queryFn: loadCheckInEvents,
  });
  const [eventId, setEventId] = useState<string>("");

  useEffect(() => {
    const events = eventsQuery.data;
    if (!events || events.length === 0) return;
    if (events.length === 1) {
      setEventId(events[0]!.id);
      return;
    }
    setEventId((current) => current || events[0]!.id);
  }, [eventsQuery.data]);

  const selected = eventsQuery.data?.find((event) => event.id === eventId);

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex max-w-lg items-center justify-end px-4 pt-4">
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            void logout().then(() => router.replace("/login"));
          }}
        >
          Sign out
        </Button>
      </div>
      {eventsQuery.isLoading ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">Loading events…</p>
      ) : eventsQuery.isError ? (
        <p className="px-4 py-8 text-center text-sm text-destructive">
          Events could not be loaded.
        </p>
      ) : (eventsQuery.data?.length ?? 0) === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          No event is available for check-in.
        </p>
      ) : (
        <>
          {(eventsQuery.data?.length ?? 0) > 1 ? (
            <div className="mx-auto max-w-lg px-4">
              <label className="block text-sm font-medium" htmlFor="gate-event">
                Event
              </label>
              <select
                id="gate-event"
                className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-sm"
                value={eventId}
                onChange={(event) => setEventId(event.target.value)}
              >
                {eventsQuery.data?.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.title}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {eventId ? (
            <EventCheckInScanner
              key={eventId}
              eventId={eventId}
              eventTitle={selected?.title}
              mode="gate"
            />
          ) : null}
        </>
      )}
    </div>
  );
}
