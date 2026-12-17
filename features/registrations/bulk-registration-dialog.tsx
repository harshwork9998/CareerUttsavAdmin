"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { LEAD_ATTRIBUTION_PLACEMENTS } from "@/lib/lead-attribution/placements";
import {
  REGISTRATION_BOARD_OPTIONS,
  REGISTRATION_CLASS_OPTIONS,
  REGISTRATION_GENDER_OPTIONS,
  REGISTRATION_STREAM_OPTIONS,
} from "@/lib/registration-validation";
import type { BulkImportHistoryItem, BulkImportProgress, BulkPreview } from "@/lib/bulk-registration/types";
import type { Event } from "@/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Defaults = {
  college: string;
  classLabel: string;
  interestedStream: string;
  board: string;
  gender: string;
  city: string;
  leadSource: string;
  leadSubSource: string;
};

const EMPTY_DEFAULTS: Defaults = {
  college: "",
  classLabel: "",
  interestedStream: "",
  board: "",
  gender: "",
  city: "",
  leadSource: "",
  leadSubSource: "",
};

async function errorMessage(response: Response): Promise<string> {
  const payload = await response.json().catch(() => ({}));
  return typeof payload.error === "string" ? payload.error : `Request failed (${response.status})`;
}

async function saveDownload(response: Response, fileName: string): Promise<void> {
  if (!response.ok) throw new Error(await errorMessage(response));
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function BulkRegistrationDialog({
  open,
  onOpenChange,
  events,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  events: Event[];
}) {
  const queryClient = useQueryClient();
  const running = useRef(false);
  const runGeneration = useRef(0);
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [defaults, setDefaults] = useState<Defaults>(EMPTY_DEFAULTS);
  const [sendEmail, setSendEmail] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BulkPreview | null>(null);
  const [progress, setProgress] = useState<BulkImportProgress | null>(null);
  const [history, setHistory] = useState<BulkImportHistoryItem[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setEventId((current) => current || events[0]?.id || "");
    void loadHistory(events[0]?.id ?? "");
  }, [open, events]);

  const leadValue = defaults.leadSource
    ? `${defaults.leadSource}|||${defaults.leadSubSource}`
    : "none";
  const selectedEvent = events.find((event) => event.id === eventId);
  const done = progress?.status === "COMPLETED" && progress.pendingCount === 0;
  const percent = progress?.percent ?? 0;

  const countLines = useMemo(() => {
    if (!preview) return [];
    const counts = preview.counts;
    return [
      ["Student rows", counts.totalRows],
      ["Valid rows", counts.validRows],
      ["Rejected rows", counts.rejectedRows],
      ["Existing mobile duplicates", counts.existingMobileDuplicates],
      ["Existing email duplicates", counts.existingEmailDuplicates],
      ["In-file mobile duplicates", counts.inFileMobileDuplicates],
      ["In-file email duplicates", counts.inFileEmailDuplicates],
      ["Invalid mobile numbers", counts.invalidMobiles],
      ["Missing mandatory fields", counts.missingMandatory],
      ["Missing seminar selections", counts.missingSeminars],
      ["More than three seminars", counts.tooManySeminars],
      ["Invalid seminar values", counts.invalidSeminarValues],
      ["Other validation failures", counts.otherFailures],
    ] as const;
  }, [preview]);

  function patchDefaults(patch: Partial<Defaults>) {
    setDefaults((current) => ({ ...current, ...patch }));
    setPreview(null);
    setConfirming(false);
  }

  function formBody(): FormData {
    const body = new FormData();
    if (file) body.set("file", file);
    body.set("eventId", eventId);
    body.set("sendEmail", sendEmail ? "true" : "false");
    body.set("defaults", JSON.stringify(defaults));
    return body;
  }

  async function loadHistory(nextEventId = eventId) {
    const response = await fetch(
      `/api/registrations/bulk/imports${nextEventId ? `?eventId=${encodeURIComponent(nextEventId)}` : ""}`,
      { cache: "no-store" }
    );
    if (!response.ok) return;
    setHistory(await response.json());
  }

  async function downloadTemplate() {
    setError("");
    const response = await fetch(
      `/api/registrations/bulk/template?eventId=${encodeURIComponent(eventId)}`
    );
    try {
      await saveDownload(response, "student-registration-template.xlsx");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not download the template.");
    }
  }

  async function validatePreview() {
    if (!file || running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setConfirming(false);
    try {
      const response = await fetch("/api/registrations/bulk/preview", {
        method: "POST",
        body: formBody(),
      });
      if (!response.ok) throw new Error(await errorMessage(response));
      setPreview(await response.json());
      setProgress(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not validate the file.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function downloadRejectedPreview() {
    const response = await fetch("/api/registrations/bulk/rejected-preview", {
      method: "POST",
      body: formBody(),
    });
    await saveDownload(response, "rejected-students.xlsx");
  }

  async function fetchProgress(importId: string): Promise<BulkImportProgress> {
    const response = await fetch(`/api/registrations/bulk/imports/${importId}`, {
      cache: "no-store",
    });
    if (!response.ok) throw new Error(await errorMessage(response));
    return response.json();
  }

  function pauseMessage(current: BulkImportProgress): string {
    const valid = current.validRows || current.successCount + current.pendingCount;
    return `Import paused. ${current.successCount} of ${valid} valid students have been imported. Resume to continue importing the remaining students.`;
  }

  async function runImport(initial: BulkImportProgress) {
    const generation = runGeneration.current;
    let current = initial;
    let failures = 0;
    let busyWaits = 0;
    setPaused(false);
    setProgress(current);
    while (
      runGeneration.current === generation &&
      current.pendingCount > 0 &&
      current.status !== "COMPLETED"
    ) {
      try {
        const response = await fetch(`/api/registrations/bulk/imports/${current.id}/continue`, {
          method: "POST",
        });
        if (!response.ok) {
          const recoverable = response.status === 408 || response.status >= 429;
          if (!recoverable) throw new Error(await errorMessage(response));
          throw new Error("interrupted");
        }
        current = await response.json();
        setProgress(current);
        if (current.busy) {
          busyWaits += 1;
          if (busyWaits > 40) {
            setPaused(true);
            setError(pauseMessage(current));
            return;
          }
          setError("Import interrupted. Your completed registrations have been saved. Attempting to resume.");
          await delay(1000);
          current = await fetchProgress(current.id);
          setProgress(current);
          continue;
        }
        failures = 0;
        busyWaits = 0;
        setError("");
      } catch (reason) {
        if (runGeneration.current !== generation) return;
        const message = reason instanceof Error ? reason.message : "";
        const recoverable =
          message === "interrupted" ||
          message.startsWith("Request failed (5") ||
          message === "Failed to fetch" ||
          isNetworkFailure(reason);
        if (!recoverable) throw reason;
        failures += 1;
        setError("Import interrupted. Your completed registrations have been saved. Attempting to resume.");
        await delay(Math.min(failures, 4) * 1000);
        try {
          current = await fetchProgress(current.id);
          setProgress(current);
        } catch {
          if (failures >= 4) {
            setPaused(true);
            setError(pauseMessage(current));
            return;
          }
          continue;
        }
        if (failures >= 4) {
          setPaused(true);
          setError(pauseMessage(current));
          return;
        }
      }
    }
    if (runGeneration.current !== generation) return;
    if (current.pendingCount > 0) return;
    setPaused(false);
    setError("");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["registrations"] }),
      queryClient.invalidateQueries({ queryKey: ["events"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["registration-attempts"] }),
    ]);
    await loadHistory();
    toast.success(`Imported ${current.successCount} students.`);
  }

  async function confirmImport() {
    if (!file || !preview || running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/registrations/bulk/imports", {
        method: "POST",
        body: formBody(),
      });
      if (!response.ok) throw new Error(await errorMessage(response));
      setConfirming(false);
      await runImport(await response.json());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Import failed.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function downloadImportFile(importId: string, kind: "imported" | "rejected") {
    try {
      const response = await fetch(`/api/registrations/bulk/imports/${importId}/${kind}`);
      await saveDownload(
        response,
        kind === "imported" ? "imported-students.xlsx" : "rejected-students.xlsx"
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not download the file.");
    }
  }

  async function resume(importId: string) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setPaused(false);
    setShowHistory(false);
    try {
      await runImport(await fetchProgress(importId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not resume the import.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) runGeneration.current += 1;
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-5 text-left">
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Bulk student registration
          </DialogTitle>
          <DialogDescription>
            Upload students for {selectedEvent?.title ?? "the selected event"}. Seminars are chosen in the spreadsheet. Email, gender, board and city can be left blank.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label>Event</Label>
              <Select
                value={eventId}
                onValueChange={(value) => {
                  setEventId(value);
                  setPreview(null);
                  setProgress(null);
                  void loadHistory(value);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select an event" />
                </SelectTrigger>
                <SelectContent>
                  {events.map((event) => (
                    <SelectItem key={event.id} value={event.id}>
                      {event.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DefaultInput label="School/College" value={defaults.college} onChange={(college) => patchDefaults({ college })} />
            <DefaultSelect label="Class" value={defaults.classLabel} options={REGISTRATION_CLASS_OPTIONS} onChange={(classLabel) => patchDefaults({ classLabel })} />
            <DefaultSelect label="Stream" value={defaults.interestedStream} options={REGISTRATION_STREAM_OPTIONS} onChange={(interestedStream) => patchDefaults({ interestedStream })} />
            <DefaultSelect label="Board" value={defaults.board} options={REGISTRATION_BOARD_OPTIONS} onChange={(board) => patchDefaults({ board })} />
            <DefaultSelect label="Gender" value={defaults.gender} options={REGISTRATION_GENDER_OPTIONS} onChange={(gender) => patchDefaults({ gender })} />
            <DefaultInput label="City" value={defaults.city} onChange={(city) => patchDefaults({ city })} />
            <div className="space-y-2 sm:col-span-2">
              <Label>Lead source</Label>
              <Select
                value={leadValue}
                onValueChange={(value) => {
                  if (value === "none") {
                    patchDefaults({ leadSource: "", leadSubSource: "" });
                    return;
                  }
                  const [leadSource, leadSubSource] = value.split("|||");
                  patchDefaults({ leadSource: leadSource ?? "", leadSubSource: leadSubSource ?? "" });
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="No lead source" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No lead source</SelectItem>
                  {LEAD_ATTRIBUTION_PLACEMENTS.filter((row) => row.isActive).map((row) => (
                    <SelectItem key={row.trackingCode} value={`${row.leadSource}|||${row.leadSubSource}`}>
                      {row.leadSubSource ? `${row.leadSource} / ${row.leadSubSource}` : row.leadSource}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Lead medium stays Direct Entry. Defaults fill empty cells only.</p>
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-lg border px-3 py-3 text-sm">
            <Checkbox
              checked={sendEmail}
              onCheckedChange={(checked) => setSendEmail(checked === true)}
            />
            <span>
              Send confirmation email when the student has an email address.
              <span className="mt-1 block text-muted-foreground">Leave this off to import without email, WhatsApp or follow-up messages.</span>
            </span>
          </label>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => void downloadTemplate()} disabled={!eventId || busy}>
              Download template
            </Button>
            <Input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="max-w-xs"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setPreview(null);
                setProgress(null);
                setConfirming(false);
              }}
            />
            <Button type="button" onClick={() => void validatePreview()} disabled={!file || busy}>
              {busy && !progress ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Validate & preview
            </Button>
            <Button type="button" variant="ghost" onClick={() => setShowHistory((current) => !current)}>
              Import history
            </Button>
          </div>

          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}

          {preview ? (
            <section className="space-y-3 rounded-lg border p-4">
              <h3 className="font-medium">Validation preview</h3>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                {countLines.map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-3 rounded-md bg-muted/50 px-3 py-2">
                    <dt>{label}</dt>
                    <dd className="font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              {preview.rejected.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm text-muted-foreground">Rejected rows keep their original values.</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void downloadRejectedPreview().catch((reason) => setError(reason.message))}>
                      Download rejected
                    </Button>
                  </div>
                  <ul className="max-h-40 space-y-1 overflow-auto text-sm">
                    {preview.rejected.slice(0, 8).map((row) => (
                      <li key={row.excelRowNumber}>Row {row.excelRowNumber}: {row.reasons.join(" ")}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {confirming ? (
                <div className="rounded-lg border border-dashed p-3 text-sm">
                  <p>Import {preview.counts.validRows} valid students and skip {preview.counts.rejectedRows} rejected rows. This cannot be undone.</p>
                  <div className="mt-3 flex gap-2">
                    <Button type="button" onClick={() => void confirmImport()} disabled={busy || preview.counts.validRows === 0}>
                      Confirm import
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setConfirming(false)} disabled={busy}>
                      Back
                    </Button>
                  </div>
                </div>
              ) : (
                <Button type="button" onClick={() => setConfirming(true)} disabled={busy || preview.counts.validRows === 0}>
                  Import valid rows
                </Button>
              )}
            </section>
          ) : null}

          {progress ? (
            <section className="space-y-3 rounded-lg border p-4">
              <h3 className="font-medium">
                {done ? "Import complete" : paused ? "Import paused" : "Importing students..."}
              </h3>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary" style={{ width: `${Math.min(percent, 100)}%` }} />
              </div>
              <p className="text-sm">
                Imported: {progress.successCount} / {progress.validRows || progress.totalRows}
              </p>
              <p className="text-sm">Progress: {percent.toFixed(1)}%</p>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <ProgressStat label="Total student rows" value={progress.totalRows} />
                <ProgressStat label="Valid rows" value={progress.validRows} />
                <ProgressStat label="Successfully imported" value={progress.successCount} />
                <ProgressStat label="Remaining rows" value={progress.pendingCount} />
                <ProgressStat label="Rejected rows" value={Math.max(0, progress.rejectedCount - progress.failedCount)} />
                <ProgressStat label="Failed rows" value={progress.failedCount} />
                <ProgressStat label="Status" value={done ? "Completed" : paused ? "Paused" : "Importing"} />
              </dl>
              {paused ? (
                <Button type="button" onClick={() => void resume(progress.id)} disabled={busy}>
                  Resume Import
                </Button>
              ) : null}
              {done ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => void downloadImportFile(progress.id, "imported")}>
                    Download imported
                  </Button>
                  <Button type="button" variant="outline" onClick={() => void downloadImportFile(progress.id, "rejected")}>
                    Download rejected
                  </Button>
                </div>
              ) : null}
            </section>
          ) : null}

          {showHistory ? (
            <section className="space-y-2">
              <h3 className="font-medium">Previous imports</h3>
              {history.length === 0 ? <p className="text-sm text-muted-foreground">No bulk imports yet.</p> : null}
              <ul className="space-y-2 text-sm">
                {history.map((item) => (
                  <li key={item.id} className="rounded-lg border px-3 py-2">
                    <p className="font-medium">{item.fileName}</p>
                    <p className="text-muted-foreground">
                      {item.status} · {item.successCount} of {item.validRows} imported · {item.pendingCount} remaining · {item.rejectedCount} rejected · {item.createdByName}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {item.status !== "COMPLETED" ? (
                        <Button type="button" size="sm" variant="outline" onClick={() => void resume(item.id)} disabled={busy}>
                          Resume
                        </Button>
                      ) : null}
                      <Button type="button" size="sm" variant="ghost" onClick={() => void downloadImportFile(item.id, "imported")}>
                        Imported
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => void downloadImportFile(item.id, "rejected")}>
                        Rejected
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isNetworkFailure(reason: unknown): boolean {
  return reason instanceof TypeError || (reason instanceof Error && reason.message === "Failed to fetch");
}

function ProgressStat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md bg-muted/50 px-3 py-2">
      <dt>{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function DefaultInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function DefaultSelect({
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
    <div className="space-y-2">
      <Label>{label}</Label>
      <Select value={value || "none"} onValueChange={(next) => onChange(next === "none" ? "" : next)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">No default</SelectItem>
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
