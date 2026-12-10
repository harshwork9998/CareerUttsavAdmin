"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CouponIssuanceView, UniversityCouponCard } from "@/lib/coupons/representatives";
import { formatAttendanceDateLabel } from "@/lib/registration-attendance";
import { formatDateTimeKolkata } from "@/lib/utils";

type EmployeeRow = {
  id: string;
  name: string;
  designation: string;
  institution: string;
  mobileNumber: string;
  mobileLast10: string;
  issuance: CouponIssuanceView | null;
  sharedMobile: boolean;
};

type EmployeeForm = {
  name: string;
  designation: string;
  institution: string;
  mobileNumber: string;
};

const EMPTY_FORM: EmployeeForm = {
  name: "",
  designation: "",
  institution: "",
  mobileNumber: "",
};

function mealLabel(status: string | undefined, dispatch: string | null | undefined): string {
  const name =
    status === "SENDING"
      ? "Sending"
      : status === "ACCEPTED" || status === "SENT"
        ? "Accepted by WhatsApp"
        : status === "DELIVERED"
          ? "Delivered"
          : status === "FAILED"
            ? "Failed"
            : "Not sent";
  if (dispatch === "resend" && (status === "ACCEPTED" || status === "DELIVERED" || status === "SENT")) {
    return `${name} (resent)`;
  }
  if (dispatch === "retry" && status === "ACCEPTED") return `${name} (retried)`;
  return name;
}

function IssuanceNote({
  issuance,
  name,
  institution,
}: {
  issuance: CouponIssuanceView | null;
  name: string;
  institution: string;
}) {
  if (!issuance) {
    return <p className="text-sm text-muted-foreground">No coupon pair yet.</p>;
  }
  const differs =
    issuance.recipientName.trim().toLowerCase() !== name.trim().toLowerCase() ||
    issuance.institution.trim().toLowerCase() !== institution.trim().toLowerCase();
  return (
    <div className="text-sm text-muted-foreground">
      <p>Lunch: {mealLabel(issuance.lunchStatus, issuance.lunchDispatch)}</p>
      <p>Snacks: {mealLabel(issuance.snacksStatus, issuance.snacksDispatch)}</p>
      <p>Lunch today: {issuance.lunchRedeemedToday ? "Redeemed" : "Not redeemed"}</p>
      <p>Snacks today: {issuance.snacksRedeemedToday ? "Redeemed" : "Not redeemed"}</p>
      {issuance.redemptions.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {issuance.redemptions.map((redemption) => (
            <li key={`${redemption.meal}-${redemption.redeemedAt}`}>
              {redemption.servingLabel} · {formatAttendanceDateLabel(redemption.redemptionDate)} ·{" "}
              {formatDateTimeKolkata(redemption.redeemedAt)} IST · {redemption.operatorName}
            </li>
          ))}
        </ul>
      ) : null}
      {differs ? (
        <p>
          Existing coupon identity: {issuance.recipientName}
          {issuance.designation ? `, ${issuance.designation}` : ""}, {issuance.institution}. This
          record does not receive a second pair.
        </p>
      ) : null}
    </div>
  );
}

function UniversityCard({
  card,
  onChanged,
}: {
  card: UniversityCouponCard;
  onChanged: () => void;
}) {
  const selectable = card.representatives.filter((row) => row.mobileLast10);
  const [selected, setSelected] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const allSelected = selectable.length > 0 && selected.length === selectable.length;

  async function deliver(mode: "send" | "resend") {
    const targets = card.representatives
      .filter((row) => selected.includes(row.selectionKey) && row.mobileLast10)
      .map((row) => ({
        name: row.name,
        designation: row.designation,
        institution: row.institution,
        phone: row.phone,
        sourceKind: "representative" as const,
        sourcePartnerId: row.partnerId,
      }));
    if (targets.length === 0) return;
    setSending(true);
    setNotice("");
    try {
      const response = await fetch("/api/coupons/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, targets }),
      });
      const body = (await response.json()) as { error?: string; results?: { meals: { meal: string; action: string; status: string }[] }[] };
      if (!response.ok) throw new Error(body.error ?? "Could not send coupons");
      const lines = (body.results ?? []).flatMap((result) =>
        result.meals.map((meal) => `${meal.meal}: ${meal.action} (${meal.status})`)
      );
      setNotice(lines.join("\n") || "Nothing was sent.");
      onChanged();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not send coupons");
    } finally {
      setSending(false);
    }
  }

  function toggleAll(checked: boolean) {
    setSelected(checked ? selectable.map((row) => row.selectionKey) : []);
  }

  function toggleOne(key: string, checked: boolean) {
    setSelected((current) =>
      checked ? [...current, key] : current.filter((item) => item !== key)
    );
  }

  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>{card.institution}</CardTitle>
          <p className="text-sm text-muted-foreground">Event {card.eventId}</p>
        </div>
        <p className="text-sm font-medium">{selected.length} selected</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox
            checked={allSelected}
            onCheckedChange={(value) => toggleAll(value === true)}
            disabled={selectable.length === 0}
            aria-label={`Select all representatives for ${card.institution}`}
          />
          Select all representatives
        </label>
        <ul className="space-y-3">
          {card.representatives.map((row) => (
            <li key={row.selectionKey} className="rounded-lg border p-3">
              <div className="flex gap-3">
                <Checkbox
                  checked={selected.includes(row.selectionKey)}
                  disabled={!row.mobileLast10}
                  onCheckedChange={(value) => toggleOne(row.selectionKey, value === true)}
                  aria-label={`Select ${row.name || "representative"}`}
                />
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">{row.name || "Unnamed representative"}</p>
                  <p className="text-sm text-muted-foreground">
                    {row.designation || "No designation"} · {row.phone || "No mobile number"}
                  </p>
                  {row.extraFields.map((field) => (
                    <p key={field.label} className="text-sm text-muted-foreground">
                      {field.label}: {field.value}
                    </p>
                  ))}
                  {row.sharedRecordCount > 1 ? (
                    <p className="text-sm text-amber-700">
                      Shared mobile number on {row.sharedRecordCount} records. One lunch coupon and
                      one snacks coupon cover all of them.
                    </p>
                  ) : null}
                  {!row.mobileLast10 ? (
                    <p className="text-sm text-destructive">This mobile number cannot be issued.</p>
                  ) : null}
                  <IssuanceNote
                    issuance={row.issuance}
                    name={row.name}
                    institution={row.institution}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={sending || selected.length === 0} onClick={() => deliver("resend")}>
            Resend
          </Button>
          <Button type="button" disabled={sending || selected.length === 0} onClick={() => deliver("send")}>
            Send
          </Button>
        </div>
        <p className="text-right text-xs text-muted-foreground">
          Accepted by WhatsApp is not confirmed delivery. A failed meal can be retried on its own.
        </p>
        {notice ? <pre className="whitespace-pre-wrap text-right text-xs">{notice}</pre> : null}
      </CardContent>
    </Card>
  );
}

export function CouponsView() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);
  const [employeeSending, setEmployeeSending] = useState(false);
  const [employeeNotice, setEmployeeNotice] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EmployeeForm>(EMPTY_FORM);
  const [importReport, setImportReport] = useState<string>("");
  const [employeeToDelete, setEmployeeToDelete] = useState<EmployeeRow | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [employeeDeleting, setEmployeeDeleting] = useState(false);

  const universities = useQuery({
    queryKey: ["coupon-universities"],
    queryFn: async () => {
      const response = await fetch("/api/coupons/representatives");
      if (!response.ok) throw new Error("Could not load representatives");
      return (await response.json()) as {
        cards: UniversityCouponCard[];
        otherEventRepresentativeCount: number;
      };
    },
  });

  const employees = useQuery({
    queryKey: ["coupon-employees", search],
    queryFn: async () => {
      const response = await fetch(`/api/coupons/employees?q=${encodeURIComponent(search)}`);
      if (!response.ok) throw new Error("Could not load employees");
      return (await response.json()) as { employees: EmployeeRow[] };
    },
  });

  const rows = employees.data?.employees ?? [];
  const allEmployeeIds = rows.map((row) => row.id);

  useEffect(() => {
    setSelectedEmployees((current) => current.filter((id) => allEmployeeIds.includes(id)));
  }, [search, allEmployeeIds.join(",")]);

  const visibleSelectedIds = useMemo(
    () => selectedEmployees.filter((id) => allEmployeeIds.includes(id)),
    [allEmployeeIds, selectedEmployees]
  );
  const allEmployeesSelected =
    allEmployeeIds.length > 0 && allEmployeeIds.every((id) => visibleSelectedIds.includes(id));

  const saveEmployee = useMutation({
    mutationFn: async () => {
      const response = await fetch(
        editingId ? `/api/coupons/employees/${editingId}` : "/api/coupons/employees",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        }
      );
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not save the employee");
    },
    onSuccess: async () => {
      setDialogOpen(false);
      setForm(EMPTY_FORM);
      setEditingId(null);
      await queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/coupons/employees/import", { method: "POST", body });
      const payload = (await response.json()) as {
        error?: string;
        savedCount?: number;
        rejected?: { row: number; reason: string }[];
      };
      if (!response.ok) throw new Error(payload.error ?? "Could not import the file");
      return payload;
    },
    onSuccess: async (payload) => {
      const rejected = payload.rejected ?? [];
      const lines = [
        `Saved ${payload.savedCount ?? 0}.`,
        ...rejected.map((item) => `Row ${item.row}: ${item.reason}`),
      ];
      setImportReport(lines.join("\n"));
      await queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
    },
    onError: (error: Error) => setImportReport(error.message),
  });

  async function deliverEmployees(mode: "send" | "resend") {
    const targets = rows
      .filter((row) => visibleSelectedIds.includes(row.id))
      .map((row) => ({
        name: row.name,
        designation: row.designation,
        institution: row.institution,
        phone: row.mobileNumber,
        sourceKind: "employee" as const,
        sourceEmployeeId: row.id,
      }));
    if (targets.length === 0) return;
    setEmployeeSending(true);
    setEmployeeNotice("");
    try {
      const response = await fetch("/api/coupons/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, targets }),
      });
      const body = (await response.json()) as {
        error?: string;
        results?: { meals: { meal: string; action: string; status: string }[] }[];
      };
      if (!response.ok) throw new Error(body.error ?? "Could not send coupons");
      const lines = (body.results ?? []).flatMap((result) =>
        result.meals.map((meal) => `${meal.meal}: ${meal.action} (${meal.status})`)
      );
      setEmployeeNotice(lines.join("\n") || "Nothing was sent.");
      await queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
    } catch (error) {
      setEmployeeNotice(error instanceof Error ? error.message : "Could not send coupons");
    } finally {
      setEmployeeSending(false);
    }
  }

  async function deleteEmployees(ids: string[]) {
    if (ids.length === 0) return;
    setEmployeeDeleting(true);
    try {
      const response = await fetch("/api/coupons/employees/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const body = (await response.json()) as {
        error?: string;
        deletedIds?: string[];
        notFoundIds?: string[];
        deletedCount?: number;
      };
      if (!response.ok) throw new Error(body.error ?? "Could not delete employees");
      const deleted = new Set(body.deletedIds ?? []);
      setSelectedEmployees((current) => current.filter((id) => !deleted.has(id)));
      await queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
      const skipped = body.notFoundIds?.length ?? 0;
      toast.success(
        `Removed ${body.deletedCount ?? deleted.size} employee${deleted.size === 1 ? "" : "s"}.${
          skipped > 0 ? ` ${skipped} were already removed.` : ""
        }`
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete employees");
    } finally {
      setEmployeeDeleting(false);
      setBulkDeleteOpen(false);
      setEmployeeToDelete(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coupons"
        description="One lunch coupon and one snacks coupon for each mobile number. WhatsApp acceptance is not confirmed delivery."
      />
      <Tabs defaultValue="partners">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="partners">Partners / Universities</TabsTrigger>
          <TabsTrigger value="employees">Employees</TabsTrigger>
        </TabsList>
        <TabsContent value="partners" className="space-y-4">
          {universities.isLoading ? <p className="text-sm text-muted-foreground">Loading universities…</p> : null}
          {universities.isError ? (
            <p className="text-sm text-destructive">Representatives could not be loaded.</p>
          ) : null}
          {(universities.data?.otherEventRepresentativeCount ?? 0) > 0 ? (
            <p className="text-sm text-muted-foreground">
              Representatives submitted for other events are not listed here.
            </p>
          ) : null}
          {universities.data?.cards.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No universities have submitted representatives for this event.
            </p>
          ) : null}
          <div className="grid gap-4">
            {universities.data?.cards.map((card) => (
              <UniversityCard
                key={card.partnerId}
                card={card}
                onChanged={() => queryClient.invalidateQueries({ queryKey: ["coupon-universities"] })}
              />
            ))}
          </div>
        </TabsContent>
        <TabsContent value="employees" className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, designation, institution, or mobile"
              className="lg:max-w-md"
              aria-label="Search employees"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  window.location.href = "/api/coupons/employees/template";
                }}
              >
                Download Excel template
              </Button>
              <label className="inline-flex">
                <input
                  className="sr-only"
                  type="file"
                  accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) upload.mutate(file);
                  }}
                />
                <span className="inline-flex h-10 cursor-pointer items-center rounded-md border px-4 text-sm font-medium">
                  Bulk upload
                </span>
              </label>
              <Button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                  setDialogOpen(true);
                }}
              >
                Add employee
              </Button>
            </div>
          </div>
          {importReport ? (
            <pre className="whitespace-pre-wrap rounded-lg border bg-muted/40 p-3 text-sm">{importReport}</pre>
          ) : null}
          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={allEmployeesSelected}
                      onCheckedChange={(value) =>
                        setSelectedEmployees(value === true ? allEmployeeIds : [])
                      }
                      disabled={allEmployeeIds.length === 0}
                      aria-label="Select all employees matching this search"
                    />
                    {allEmployeesSelected ? "Deselect all in view" : "Select all in view"}
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={visibleSelectedIds.length === 0}
                    onClick={() => setSelectedEmployees([])}
                  >
                    Deselect all
                  </Button>
                </div>
                <p className="text-sm">
                  {visibleSelectedIds.length} selected
                  {visibleSelectedIds.length !== selectedEmployees.length
                    ? ` (${selectedEmployees.length - visibleSelectedIds.length} hidden by filter)`
                    : ""}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="py-2 pr-3 font-medium"> </th>
                      <th className="py-2 pr-3 font-medium">Name</th>
                      <th className="py-2 pr-3 font-medium">Designation</th>
                      <th className="py-2 pr-3 font-medium">Institution</th>
                      <th className="py-2 pr-3 font-medium">Mobile</th>
                      <th className="py-2 pr-3 font-medium">Coupon</th>
                      <th className="py-2 font-medium"> </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const shared =
                        row.issuance &&
                        (row.issuance.recipientName.trim().toLowerCase() !== row.name.trim().toLowerCase() ||
                          row.issuance.institution.trim().toLowerCase() !==
                            row.institution.trim().toLowerCase());
                      return (
                        <tr key={row.id} className="border-b align-top">
                          <td className="py-3 pr-3">
                            <Checkbox
                              checked={selectedEmployees.includes(row.id)}
                              onCheckedChange={(value) =>
                                setSelectedEmployees((current) =>
                                  value === true
                                    ? [...current, row.id]
                                    : current.filter((id) => id !== row.id)
                                )
                              }
                              aria-label={`Select ${row.name}`}
                            />
                          </td>
                          <td className="py-3 pr-3">{row.name}</td>
                          <td className="py-3 pr-3">{row.designation}</td>
                          <td className="py-3 pr-3">{row.institution}</td>
                          <td className="py-3 pr-3">{row.mobileNumber}</td>
                          <td className="py-3 pr-3">
                            <p>Lunch: {mealLabel(row.issuance?.lunchStatus, row.issuance?.lunchDispatch)}</p>
                            <p>Snacks: {mealLabel(row.issuance?.snacksStatus, row.issuance?.snacksDispatch)}</p>
                            <p>
                              Today: Lunch {row.issuance?.lunchRedeemedToday ? "redeemed" : "not redeemed"}, Snacks{" "}
                              {row.issuance?.snacksRedeemedToday ? "redeemed" : "not redeemed"}
                            </p>
                            {row.issuance?.redemptions.length ? (
                              <ul>
                                {row.issuance.redemptions.map((redemption) => (
                                  <li key={`${redemption.meal}-${redemption.redeemedAt}`}>
                                    {redemption.servingLabel} · {formatAttendanceDateLabel(redemption.redemptionDate)} ·{" "}
                                    {formatDateTimeKolkata(redemption.redeemedAt)} IST · {redemption.operatorName}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                            {row.sharedMobile ? (
                              <p className="text-amber-700">
                                Shared mobile number. One lunch coupon and one snacks coupon cover
                                every record with this number.
                              </p>
                            ) : null}
                            {shared && row.issuance ? (
                              <p className="text-amber-700">
                                Shared number. Existing coupon: {row.issuance.recipientName},{" "}
                                {row.issuance.institution}.
                              </p>
                            ) : null}
                          </td>
                          <td className="py-3">
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setEditingId(row.id);
                                  setForm({
                                    name: row.name,
                                    designation: row.designation,
                                    institution: row.institution,
                                    mobileNumber: row.mobileNumber,
                                  });
                                  setDialogOpen(true);
                                }}
                              >
                                Edit
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setEmployeeToDelete(row)}
                              >
                                Delete
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {employees.isLoading ? <p className="text-sm text-muted-foreground">Loading employees…</p> : null}
              {!employees.isLoading && rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No employees match this search.</p>
              ) : null}
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={employeeDeleting || visibleSelectedIds.length === 0}
                  onClick={() => setBulkDeleteOpen(true)}
                >
                  Delete selected ({visibleSelectedIds.length})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={employeeSending || visibleSelectedIds.length === 0}
                  onClick={() => deliverEmployees("resend")}
                >
                  Resend
                </Button>
                <Button
                  type="button"
                  disabled={employeeSending || visibleSelectedIds.length === 0}
                  onClick={() => deliverEmployees("send")}
                >
                  Send
                </Button>
              </div>
              <p className="text-right text-xs text-muted-foreground">
                Accepted by WhatsApp is not confirmed delivery. Resend uses the original coupon.
              </p>
              {employeeNotice ? (
                <pre className="whitespace-pre-wrap text-right text-xs">{employeeNotice}</pre>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <AlertDialog open={Boolean(employeeToDelete)} onOpenChange={(open) => !open && setEmployeeToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete employee?</AlertDialogTitle>
            <AlertDialogDescription>
              {employeeToDelete
                ? `This removes ${employeeToDelete.name} (${employeeToDelete.designation}, ${employeeToDelete.institution}) from the active employee list. Their issued coupon QRs will stop working. Historical issuance and redemption records are kept.`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={employeeDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={employeeDeleting || !employeeToDelete}
              onClick={(event) => {
                event.preventDefault();
                if (employeeToDelete) void deleteEmployees([employeeToDelete.id]);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete selected employees?</AlertDialogTitle>
            <AlertDialogDescription>
              {visibleSelectedIds.length} employee{visibleSelectedIds.length === 1 ? "" : "s"} matching
              the current search will be removed from Send, Resend, and WhatsApp keyword retrieval.
              Coupon QRs already issued to them will be rejected at scan. Audit history is preserved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={employeeDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={employeeDeleting || visibleSelectedIds.length === 0}
              onClick={(event) => {
                event.preventDefault();
                void deleteEmployees(visibleSelectedIds);
              }}
            >
              Delete {visibleSelectedIds.length}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit employee" : "Add employee"}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              saveEmployee.mutate();
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="employee-name">Name</Label>
              <Input
                id="employee-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="employee-designation">Designation</Label>
              <Input
                id="employee-designation"
                value={form.designation}
                onChange={(event) => setForm({ ...form, designation: event.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="employee-institution">Institution</Label>
              <Input
                id="employee-institution"
                value={form.institution}
                onChange={(event) => setForm({ ...form, institution: event.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="employee-mobile">Mobile number</Label>
              <Input
                id="employee-mobile"
                value={form.mobileNumber}
                onChange={(event) => setForm({ ...form, mobileNumber: event.target.value })}
                required
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={saveEmployee.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
