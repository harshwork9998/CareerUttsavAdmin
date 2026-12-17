"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { normalizeIndianMobileInput } from "@/lib/indian-mobile";
import { formatAttendanceDateLabel } from "@/lib/registration-attendance";
import {
  REGISTRATION_BOARD_OPTIONS,
  REGISTRATION_CLASS_OPTIONS,
  REGISTRATION_GENDER_OPTIONS,
  REGISTRATION_STREAM_OPTIONS,
} from "@/lib/registration-validation";
import { eventsService } from "@/services/api";

type SeminarOption = {
  id: string;
  title: string;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  hall: number | null;
};

type ContextResponse = {
  eventId: string;
  dates: string[];
  today: string;
  selectedDate: string | null;
  registrationOpen: boolean;
  seminarsByDate: Record<string, SeminarOption[]>;
};

type DuplicateResponse = {
  duplicate: boolean;
  registration?: {
    studentName: string;
    registrationNumber: string;
    college: string;
    phone: string;
  };
};

type SuccessRegistration = {
  studentName?: string;
  registrationNumber?: string;
  college?: string;
  seminarInterests?: string[];
  attendanceDates?: string[];
};

const EMPTY = {
  studentName: "",
  phone: "",
  email: "",
  parentPhone: "",
  college: "",
  classLabel: "",
  interestedStream: "",
  board: "",
  gender: "",
  city: "",
};

export function OnSpotRegistrationPage() {
  const nameRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);
  const operationRef = useRef<string | null>(null);
  const [eventId, setEventId] = useState(CURRENT_EVENT_ID);
  const [selectedDate, setSelectedDate] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [seminarIds, setSeminarIds] = useState<string[]>([]);
  const [sendEmail, setSendEmail] = useState(false);
  const [duplicate, setDuplicate] = useState<DuplicateResponse | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<SuccessRegistration | null>(null);

  const eventsQuery = useQuery({
    queryKey: ["events"],
    queryFn: () => eventsService.getAll(),
  });
  const contextQuery = useQuery({
    queryKey: ["on-spot-context", eventId],
    queryFn: async () => {
      const response = await fetch(`/api/on-spot-registration?eventId=${encodeURIComponent(eventId)}`);
      if (!response.ok) throw new Error("context");
      return (await response.json()) as ContextResponse;
    },
  });

  useEffect(() => {
    const today = contextQuery.data?.today;
    const dates = contextQuery.data?.dates ?? [];
    if (!today) return;
    setSelectedDate((current) => (current && dates.includes(current) ? current : today && dates.includes(today) ? today : dates[0] ?? ""));
  }, [contextQuery.data?.today, contextQuery.data?.dates, eventId]);

  const seminars = contextQuery.data?.seminarsByDate[selectedDate] ?? [];
  const open = Boolean(contextQuery.data && selectedDate && selectedDate === contextQuery.data.today);
  const eventTitle = useMemo(() => {
    return eventsQuery.data?.find((event) => event.id === eventId)?.title ?? "Career Uttsav";
  }, [eventsQuery.data, eventId]);

  useEffect(() => {
    const phone = normalizeIndianMobileInput(form.phone);
    if (!phone) {
      setDuplicate(null);
      return;
    }
    const requestId = ++requestRef.current;
    const timer = window.setTimeout(() => {
      void fetch(
        `/api/on-spot-registration/duplicate?eventId=${encodeURIComponent(eventId)}&phone=${encodeURIComponent(phone)}`
      )
        .then((response) => response.json())
        .then((body: DuplicateResponse) => {
          if (requestId === requestRef.current) setDuplicate(body);
        })
        .catch(() => {
          if (requestId === requestRef.current) setDuplicate(null);
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [form.phone, eventId]);

  function patch(partial: Partial<typeof EMPTY>) {
    setForm((current) => ({ ...current, ...partial }));
  }

  function toggleSeminar(id: string) {
    setSeminarIds((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= 3) return current;
      return [...current, id];
    });
  }

  function nextStudent() {
    requestRef.current += 1;
    operationRef.current = null;
    setForm(EMPTY);
    setSeminarIds([]);
    setSendEmail(false);
    setDuplicate(null);
    setError("");
    setSuccess(null);
    setSubmitting(false);
    window.setTimeout(() => nameRef.current?.focus(), 0);
  }

  async function submit() {
    if (!open || submitting || duplicate?.duplicate) return;
    setSubmitting(true);
    setError("");
    const operationId = operationRef.current ?? crypto.randomUUID();
    operationRef.current = operationId;
    try {
      const response = await fetch("/api/on-spot-registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          operationId,
          ...form,
          seminarIds,
          selectedDate,
          sendConfirmationEmail: sendEmail,
        }),
      });
      const body = (await response.json()) as {
        error?: string;
        code?: string;
        registration?: SuccessRegistration & {
          studentName?: string;
          registrationNumber?: string;
          college?: string;
        };
      };
      if (!response.ok) {
        setError(body.error || "Registration could not be completed.");
        if (body.code !== "already_registered") operationRef.current = operationId;
        return;
      }
      operationRef.current = null;
      setSuccess(body.registration ?? null);
    } catch {
      setError("Could not reach the server. Submit again to retry this registration.");
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    const attendance = success.attendanceDates?.[0];
    return (
      <div className="mx-auto max-w-lg space-y-4 px-4 py-6">
        <div className="rounded-2xl border-4 border-emerald-700 bg-emerald-600 p-5 text-center text-white">
          <CheckCircle2 className="mx-auto mb-2 h-14 w-14" aria-hidden />
          <p className="text-2xl font-bold">REGISTERED & CHECKED IN</p>
          <p className="mt-3 text-xl font-semibold">{success.studentName}</p>
          <p className="mt-2 font-mono text-lg">{success.registrationNumber}</p>
          <p className="text-base">{success.college}</p>
          {attendance ? <p className="mt-2 text-sm">{formatAttendanceDateLabel(attendance)}</p> : null}
          {success.seminarInterests && success.seminarInterests.length > 0 ? (
            <p className="mt-2 text-sm">{success.seminarInterests.join(", ")}</p>
          ) : null}
          <p className="mt-3 text-sm">Pass ID is the gate QR.</p>
        </div>
        <Button type="button" className="h-14 w-full text-base" onClick={nextStudent}>
          Next Student
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">On-Spot Registration</h1>
          <p className="text-sm text-muted-foreground">{eventTitle}</p>
        </div>
        <label className="text-right text-sm">
          <span className="mb-1 block text-muted-foreground">Date</span>
          <select
            className="h-10 rounded-md border bg-background px-2"
            value={selectedDate}
            onChange={(event) => {
              setSelectedDate(event.target.value);
              setSeminarIds([]);
            }}
          >
            {(contextQuery.data?.dates ?? []).map((date) => (
              <option key={date} value={date}>
                {formatAttendanceDateLabel(date)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {(eventsQuery.data ?? []).length > 1 ? (
        <label className="block text-sm">
          Event
          <select
            className="mt-1 h-10 w-full rounded-md border bg-background px-2"
            value={eventId}
            onChange={(event) => {
              setEventId(event.target.value);
              setSeminarIds([]);
            }}
          >
            {eventsQuery.data?.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {!open ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          On-Spot Registration is not currently available
          {selectedDate ? ` for ${formatAttendanceDateLabel(selectedDate)}` : ""}. You can review that
          day's seminars. Register & Check In is available only on the event day.
        </p>
      ) : null}
      <Field label="Student name" required>
        <Input ref={nameRef} value={form.studentName} onChange={(event) => patch({ studentName: event.target.value })} />
      </Field>
      <Field label="Student mobile" required>
        <Input inputMode="tel" value={form.phone} onChange={(event) => patch({ phone: event.target.value })} />
      </Field>
      {duplicate?.duplicate && duplicate.registration ? (
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <p className="font-semibold">Student Already Registered</p>
          <p>{duplicate.registration.studentName}</p>
          <p className="font-mono">{duplicate.registration.registrationNumber}</p>
          <p>{duplicate.registration.college}</p>
          <p className="mt-1">Use Gate check-in for this pass. A new registration was not created.</p>
        </div>
      ) : null}
      <Field label="Email">
        <Input type="email" value={form.email} onChange={(event) => patch({ email: event.target.value })} />
      </Field>
      <Field label="Parent mobile">
        <Input inputMode="tel" value={form.parentPhone} onChange={(event) => patch({ parentPhone: event.target.value })} />
      </Field>
      <Field label="School or college" required>
        <Input value={form.college} onChange={(event) => patch({ college: event.target.value })} />
      </Field>
      <Choice label="Class" value={form.classLabel} options={REGISTRATION_CLASS_OPTIONS} onChange={(classLabel) => patch({ classLabel })} />
      <Choice label="Stream" value={form.interestedStream} options={REGISTRATION_STREAM_OPTIONS} onChange={(interestedStream) => patch({ interestedStream })} />
      <Choice label="Board" value={form.board} options={REGISTRATION_BOARD_OPTIONS} onChange={(board) => patch({ board })} />
      <Choice label="Gender" value={form.gender} options={REGISTRATION_GENDER_OPTIONS} onChange={(gender) => patch({ gender })} />
      <Field label="City" required>
        <Input value={form.city} onChange={(event) => patch({ city: event.target.value })} />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Seminars (up to 3)</legend>
        {seminars.length === 0 ? <p className="text-sm text-muted-foreground">No seminars are scheduled for this date.</p> : null}
        {seminars.map((seminar) => {
          const checked = seminarIds.includes(seminar.id);
          const disabled = !checked && seminarIds.length >= 3;
          return (
            <label key={seminar.id} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={checked}
                disabled={disabled}
                onChange={() => toggleSeminar(seminar.id)}
              />
              <span>
                <span className="font-medium">{seminar.title}</span>
                <span className="block text-muted-foreground">
                  {[seminar.startTime, seminar.endTime].filter(Boolean).join("–")}
                  {seminar.hall ? ` · Hall ${seminar.hall}` : ""}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={sendEmail} onChange={(event) => setSendEmail(event.target.checked)} />
        Send confirmation email
      </label>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="button" className="h-14 w-full text-base" disabled={!open || submitting || Boolean(duplicate?.duplicate)} onClick={() => void submit()}>
        {submitting ? "Registering…" : "Register & Check In"}
      </Button>
    </div>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label>
        {label}
        {required ? " *" : ""}
      </Label>
      {children}
    </div>
  );
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1">
      <Label>{label} *</Label>
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue placeholder={`Select ${label.toLowerCase()}`} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
