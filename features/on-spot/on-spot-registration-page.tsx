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

  const dateLabel = selectedDate ? formatAttendanceDateLabel(selectedDate) : "";
  const contextReady = Boolean(contextQuery.data);
  const multipleEvents = (eventsQuery.data ?? []).length > 1;
  const duplicateVisible = Boolean(duplicate?.duplicate && duplicate.registration);
  const emailRow = duplicateVisible ? 3 : 2;
  const schoolRow = emailRow + 1;
  const classRow = schoolRow + 1;
  const boardRow = classRow + 1;

  if (success) {
    const attendance = success.attendanceDates?.[0];
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-3 lg:h-[calc(100dvh-3rem)] lg:max-w-xl lg:justify-center">
        <div className="rounded-2xl border-4 border-emerald-700 bg-emerald-600 p-5 text-center text-white">
          <CheckCircle2 className="mx-auto mb-2 h-12 w-12" aria-hidden />
          <p className="text-2xl font-bold">REGISTERED & CHECKED IN</p>
          <p className="mt-2 text-xl font-semibold">{success.studentName}</p>
          <p className="mt-1 font-mono text-lg">{success.registrationNumber}</p>
          <p className="text-base">{success.college}</p>
          {attendance ? <p className="mt-2 text-sm">{formatAttendanceDateLabel(attendance)}</p> : null}
          {success.seminarInterests && success.seminarInterests.length > 0 ? (
            <p className="mt-2 text-sm">{success.seminarInterests.join(", ")}</p>
          ) : null}
          <p className="mt-2 text-sm">Pass ID is the gate QR.</p>
        </div>
        <Button type="button" className="h-12 w-full text-base lg:h-14" onClick={nextStudent}>
          Next Student
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-3 lg:mx-0 lg:h-[calc(100dvh-3rem)] lg:max-h-[calc(100dvh-3rem)] lg:max-w-none lg:gap-2 lg:overflow-hidden">
      <header className="flex shrink-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold leading-tight lg:text-xl">On-Spot Registration</h1>
          <p className="truncate text-sm text-muted-foreground">{eventTitle}</p>
          {multipleEvents ? (
            <label className="mt-1 block max-w-xs text-xs text-muted-foreground">
              Event
              <select
                className="mt-0.5 h-8 w-full rounded-md border bg-background px-2 text-sm text-foreground"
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
        </div>
        <label className="shrink-0 text-right text-xs font-medium text-muted-foreground">
          <span className="mb-0.5 block">Date</span>
          <select
            className="h-10 min-w-[11.5rem] rounded-md border bg-background px-2 text-sm font-semibold text-foreground"
            value={selectedDate}
            aria-label="Attendance date"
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
      </header>

      {contextReady && open ? (
        <p className="shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs leading-snug text-emerald-950 lg:text-sm">
          Register & Check In is available for {dateLabel}.
        </p>
      ) : null}
      {contextReady && !open ? (
        <p className="shrink-0 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs leading-snug text-amber-950 lg:text-sm">
          On-Spot Registration is not currently available{dateLabel ? ` for ${dateLabel}` : ""}. Review
          that day&apos;s seminars. Register & Check In is available only on the event day.
        </p>
      ) : null}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(16.5rem,0.85fr)] lg:gap-3 lg:overflow-hidden">
        <section className="min-h-0 lg:overflow-y-auto lg:pr-1">
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 lg:gap-x-3 lg:gap-y-1.5">
            <Field label="Student name" required className="lg:col-start-1 lg:row-start-1">
              <Input
                ref={nameRef}
                className="h-10 lg:h-9"
                value={form.studentName}
                onChange={(event) => patch({ studentName: event.target.value })}
              />
            </Field>
            <Field label="Student mobile" required className="lg:col-start-2 lg:row-start-1">
              <Input
                className="h-10 lg:h-9"
                inputMode="tel"
                value={form.phone}
                onChange={(event) => patch({ phone: event.target.value })}
              />
            </Field>
            {duplicateVisible && duplicate?.registration ? (
              <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900 lg:col-span-2 lg:row-start-2">
                <p className="font-semibold">Student Already Registered</p>
                <p>
                  {duplicate.registration.studentName}
                  <span className="mx-1 font-mono">{duplicate.registration.registrationNumber}</span>
                  {duplicate.registration.college}
                </p>
                <p className="text-xs">Use Gate check-in for this pass. A new registration was not created.</p>
              </div>
            ) : null}
            <Field label="Email" className={emailRow === 3 ? "lg:col-start-1 lg:row-start-3" : "lg:col-start-1 lg:row-start-2"}>
              <Input
                className="h-10 lg:h-9"
                type="email"
                value={form.email}
                onChange={(event) => patch({ email: event.target.value })}
              />
            </Field>
            <Field label="Parent mobile" className={emailRow === 3 ? "lg:col-start-2 lg:row-start-3" : "lg:col-start-2 lg:row-start-2"}>
              <Input
                className="h-10 lg:h-9"
                inputMode="tel"
                value={form.parentPhone}
                onChange={(event) => patch({ parentPhone: event.target.value })}
              />
            </Field>
            <Field
              label="School or college"
              required
              className={schoolRow === 4 ? "lg:col-start-1 lg:row-start-4" : "lg:col-start-1 lg:row-start-3"}
            >
              <Input
                className="h-10 lg:h-9"
                value={form.college}
                onChange={(event) => patch({ college: event.target.value })}
              />
            </Field>
            <Field
              label="City"
              required
              className={schoolRow === 4 ? "lg:col-start-2 lg:row-start-4" : "lg:col-start-2 lg:row-start-3"}
            >
              <Input
                className="h-10 lg:h-9"
                value={form.city}
                onChange={(event) => patch({ city: event.target.value })}
              />
            </Field>
            <Choice
              label="Class"
              value={form.classLabel}
              options={REGISTRATION_CLASS_OPTIONS}
              onChange={(classLabel) => patch({ classLabel })}
              className={classRow === 5 ? "lg:col-start-1 lg:row-start-5" : "lg:col-start-1 lg:row-start-4"}
            />
            <Choice
              label="Stream"
              value={form.interestedStream}
              options={REGISTRATION_STREAM_OPTIONS}
              onChange={(interestedStream) => patch({ interestedStream })}
              className={classRow === 5 ? "lg:col-start-2 lg:row-start-5" : "lg:col-start-2 lg:row-start-4"}
            />
            <Choice
              label="Board"
              value={form.board}
              options={REGISTRATION_BOARD_OPTIONS}
              onChange={(board) => patch({ board })}
              className={boardRow === 6 ? "lg:col-start-1 lg:row-start-6" : "lg:col-start-1 lg:row-start-5"}
            />
            <Choice
              label="Gender"
              value={form.gender}
              options={REGISTRATION_GENDER_OPTIONS}
              onChange={(gender) => patch({ gender })}
              className={boardRow === 6 ? "lg:col-start-2 lg:row-start-6" : "lg:col-start-2 lg:row-start-5"}
            />
          </div>
        </section>

        <section className="flex min-h-0 flex-col rounded-xl border bg-card lg:overflow-hidden">
          <div className="flex shrink-0 items-baseline justify-between gap-2 border-b px-3 py-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">Seminars</h2>
              <p className="truncate text-xs text-muted-foreground">
                {dateLabel ? `Showing seminars for ${dateLabel}` : "Select a date to see seminars"}
              </p>
            </div>
            <p className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
              {seminarIds.length} / 3 seminars selected
            </p>
          </div>
          <div className="max-h-52 space-y-1 overflow-y-auto px-3 py-2 lg:max-h-none lg:min-h-0 lg:flex-1">
            {seminars.length === 0 ? (
              <p className="text-sm text-muted-foreground">No seminars are scheduled for this date.</p>
            ) : null}
            {seminars.map((seminar) => {
              const checked = seminarIds.includes(seminar.id);
              const disabled = !checked && seminarIds.length >= 3;
              return (
                <label key={seminar.id} className="flex items-start gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted/60">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggleSeminar(seminar.id)}
                  />
                  <span className="min-w-0">
                    <span className="block font-medium leading-tight">{seminar.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {[seminar.startTime, seminar.endTime].filter(Boolean).join("–")}
                      {seminar.hall ? ` · Hall ${seminar.hall}` : ""}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <div className="shrink-0 space-y-2 border-t bg-card px-3 py-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={sendEmail} onChange={(event) => setSendEmail(event.target.checked)} />
              Send confirmation email
            </label>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button
              type="button"
              className="h-12 w-full text-base lg:h-11"
              disabled={!open || submitting || Boolean(duplicate?.duplicate)}
              onClick={() => void submit()}
            >
              {submitting ? "Registering…" : "Register & Check In"}
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}

function Field({
  label,
  required,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`space-y-0.5 ${className ?? ""}`}>
      <Label className="text-xs font-medium text-muted-foreground">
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
  className,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <div className={`space-y-0.5 ${className ?? ""}`}>
      <Label className="text-xs font-medium text-muted-foreground">{label} *</Label>
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger className="h-10 lg:h-9">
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
