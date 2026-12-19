"use client";

import { useEffect, useState } from "react";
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
import { Badge } from "@/components/ui/badge";
import { couponDispatchNotice, parseCouponApiBody } from "@/lib/coupons/coupon-api-body";
import { isOrganizerDesignation } from "@/lib/coupons/organizer-redemption";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import type { FoodZone, FoodZoneFilter } from "@/lib/coupons/food-zone";
import type { RepresentativeCouponRow, UniversityCouponCard } from "@/lib/coupons/representatives";
import {
  bulkSetFoodZoneByRecipientIds,
  defaultZoneForRow,
  saveRecipientFoodZone,
} from "@/features/coupons/coupon-recipient-zone";
import { couponDeliveryRefetchInterval, retainVisibleEmployeeSelection } from "@/lib/coupons/delivery-status";
import {
  CompactCouponStatus,
  FoodZoneFilterSelect,
  RecipientFoodZoneSelect,
  foodZoneDisplay,
  matchesFoodZoneFilter,
} from "@/features/coupons/coupon-zone-ui";

type EmployeeRow = {
  id: string;
  name: string;
  designation: string;
  institution: string;
  mobileNumber: string;
  mobileLast10: string;
  recipientId: string | null;
  foodZone: FoodZone | null;
  issuance: import("@/lib/coupons/representatives").CouponIssuanceView | null;
  sharedMobile: boolean;
  groupId?: string | null;
  groupName?: string | null;
};

type EmployeeGroupSummary = { id: string; name: string; employeeCount: number };

type EmployeeForm = {
  name: string;
  designation: string;
  institution: string;
  mobileNumber: string;
  groupId?: string;
};

const EMPTY_FORM: EmployeeForm = {
  name: "",
  designation: "",
  institution: "",
  mobileNumber: "",
};

function UniversityCard({
  card,
  onChanged,
  zoneFilter,
}: {
  card: UniversityCouponCard;
  onChanged: () => void;
  zoneFilter: FoodZoneFilter;
}) {
  const visibleReps = card.representatives.filter((row) =>
    matchesFoodZoneFilter(row.foodZone ?? defaultZoneForRow("representative"), zoneFilter)
  );
  const selectable = visibleReps.filter((row) => row.mobileLast10);
  const [selected, setSelected] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [bulkZone, setBulkZone] = useState<FoodZone>("ZONE_1");
  const [zoneSaving, setZoneSaving] = useState(false);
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
      const body = parseCouponApiBody(await response.text());
      if (!response.ok || body.error) throw new Error(body.error ?? "Could not send coupons");
      const lines = (body.results ?? []).flatMap((result) => couponDispatchNotice(result.meals));
      setNotice(lines.filter(Boolean).join("\n") || "Nothing was sent.");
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

  async function applyBulkZone() {
    const chosen = card.representatives.filter((row) => selected.includes(row.selectionKey));
    if (chosen.length === 0) return;
    setZoneSaving(true);
    try {
      const ids = chosen.map((row) => row.recipientId).filter((id): id is string => Boolean(id));
      if (ids.length > 0) {
        await bulkSetFoodZoneByRecipientIds(ids, bulkZone);
      }
      for (const row of chosen.filter((r) => !r.recipientId && r.mobileLast10)) {
        await saveRecipientFoodZone({
          phone: row.phone,
          foodZone: bulkZone,
          name: row.name,
          institution: row.institution,
          designation: row.designation,
          sourceKind: "representative",
          sourcePartnerId: row.partnerId,
        });
      }
      onChanged();
      toast.success(`Food zone updated for ${chosen.length} record(s)`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update zones");
    } finally {
      setZoneSaving(false);
    }
  }

  async function updateRowZone(row: RepresentativeCouponRow, zone: FoodZone) {
    if (!row.mobileLast10) return;
    setZoneSaving(true);
    try {
      if (row.recipientId) {
        await bulkSetFoodZoneByRecipientIds([row.recipientId], zone);
      } else {
        await saveRecipientFoodZone({
          phone: row.phone,
          foodZone: zone,
          name: row.name,
          institution: row.institution,
          designation: row.designation,
          sourceKind: "representative",
          sourcePartnerId: row.partnerId,
        });
      }
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save zone");
    } finally {
      setZoneSaving(false);
    }
  }

  if (visibleReps.length === 0) return null;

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
          {visibleReps.map((row) => (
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
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-xs font-medium text-muted-foreground">Food zone</span>
                    <RecipientFoodZoneSelect
                      value={row.foodZone ?? defaultZoneForRow("representative")}
                      disabled={zoneSaving || !row.mobileLast10}
                      onChange={(zone) => void updateRowZone(row, zone)}
                    />
                    <span className="text-xs text-muted-foreground">
                      Current: {foodZoneDisplay(row.foodZone)}
                    </span>
                  </div>
                  <CompactCouponStatus
                    issuance={row.issuance}
                    sharedMobile={row.sharedRecordCount > 1}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <RecipientFoodZoneSelect value={bulkZone} onChange={setBulkZone} />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={zoneSaving || selected.length === 0}
              onClick={() => void applyBulkZone()}
            >
              Set zone for selected
            </Button>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={sending || selected.length === 0} onClick={() => deliver("resend")}>
            Resend
          </Button>
          <Button type="button" disabled={sending || selected.length === 0} onClick={() => deliver("send")}>
            Send
          </Button>
        </div>
        <p className="text-right text-xs text-muted-foreground">
          Processing means WhatsApp accepted the request. Sent, Delivered and Read appear only after WhatsApp confirms them. A failed meal can be retried on its own.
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
  const [partnerZoneFilter, setPartnerZoneFilter] = useState<FoodZoneFilter>("ALL");
  const [employeeZoneFilter, setEmployeeZoneFilter] = useState<FoodZoneFilter>("ALL");
  const [employeeBulkZone, setEmployeeBulkZone] = useState<FoodZone>("ZONE_2");
  const [employeeZoneSaving, setEmployeeZoneSaving] = useState(false);
  const [groupView, setGroupView] = useState("all");
  const [groupDraft, setGroupDraft] = useState("");
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteGroupOpen, setDeleteGroupOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState("ungrouped");
  const [sendConfirm, setSendConfirm] = useState<null | "send" | "resend">(null);
  const [selectAllGroupNote, setSelectAllGroupNote] = useState("");
  const [explicitGroupRows, setExplicitGroupRows] = useState<EmployeeRow[]>([]);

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
    refetchInterval: (query) =>
      couponDeliveryRefetchInterval(
        (query.state.data?.cards ?? []).flatMap((card) =>
          card.representatives.flatMap((row) =>
            row.issuance ? [row.issuance.lunchStatus, row.issuance.snacksStatus] : []
          )
        )
      ),
    refetchIntervalInBackground: false,
  });

  const employees = useQuery({
    queryKey: ["coupon-employees", search, groupView],
    queryFn: async () => {
      const response = await fetch(
        `/api/coupons/employees?q=${encodeURIComponent(search)}&group=${encodeURIComponent(groupView)}`
      );
      if (!response.ok) throw new Error("Could not load employees");
      return (await response.json()) as {
        employees: EmployeeRow[];
        groups: {
          groups: EmployeeGroupSummary[];
          ungroupedCount: number;
          totalCount: number;
        };
        foodCouponsEnabled?: boolean;
      };
    },
    refetchInterval: (query) =>
      couponDeliveryRefetchInterval(
        (query.state.data?.employees ?? []).flatMap((row) =>
          row.issuance ? [row.issuance.lunchStatus, row.issuance.snacksStatus] : []
        )
      ),
    refetchIntervalInBackground: false,
  });

  const employeeRows = employees.data?.employees ?? [];
  const rows = employeeRows.filter((row) =>
    matchesFoodZoneFilter(row.foodZone ?? defaultZoneForRow("employee"), employeeZoneFilter)
  );
  const allEmployeeIds = rows.map((row) => row.id);

  useEffect(() => {
    setSelectedEmployees((current) => retainVisibleEmployeeSelection(current, allEmployeeIds));
  }, [search, groupView, allEmployeeIds.join(",")]);

  const visibleSelectedIds = selectedEmployees.filter((id) => allEmployeeIds.includes(id));
  const allEmployeesSelected =
    allEmployeeIds.length > 0 && allEmployeeIds.every((id) => visibleSelectedIds.includes(id));

  const saveEmployee = useMutation({
    mutationFn: async () => {
      const response = await fetch(
        editingId ? `/api/coupons/employees/${editingId}` : "/api/coupons/employees",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...form,
            groupId: editingId ? undefined : groupView === "all" || groupView === "ungrouped" ? form.groupId : groupView,
          }),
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
      if (groupView !== "all" && groupView !== "ungrouped") body.set("groupId", groupView);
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

  const dispatchRows = explicitGroupRows.length > 0 ? explicitGroupRows : rows.filter((row) => visibleSelectedIds.includes(row.id));

  async function deliverEmployees(mode: "send" | "resend") {
    const targets = dispatchRows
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
        body: JSON.stringify({
          mode,
          targets,
          confirmation: {
            eventId: CURRENT_EVENT_ID,
            view: groupView,
            employeeIds: targets.map((target) => target.sourceEmployeeId),
          },
        }),
      });
      const body = parseCouponApiBody(await response.text());
      if (!response.ok || body.error) throw new Error(body.error ?? "Could not send coupons");
      const lines = (body.results ?? []).flatMap((result) => couponDispatchNotice(result.meals));
      setEmployeeNotice(lines.filter(Boolean).join("\n") || "Nothing was sent.");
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
      {employees.data?.foodCouponsEnabled === false ? (
        <p className="text-sm font-medium">
          Digital food coupons are disabled. Please use physical passes.
        </p>
      ) : null}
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
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">Filter by zone</span>
            <FoodZoneFilterSelect value={partnerZoneFilter} onChange={setPartnerZoneFilter} />
          </div>
          <div className="grid gap-4">
            {universities.data?.cards.map((card) => (
              <UniversityCard
                key={card.partnerId}
                card={card}
                zoneFilter={partnerZoneFilter}
                onChanged={() => {
                  void queryClient.invalidateQueries({ queryKey: ["coupon-universities"] });
                  void queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
                }}
              />
            ))}
          </div>
        </TabsContent>
        <TabsContent value="employees" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["all", "All Employees", employees.data?.groups.totalCount ?? 0],
                ["ungrouped", "Ungrouped", employees.data?.groups.ungroupedCount ?? 0],
              ] as const
            ).map(([id, label, count]) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={groupView === id ? "default" : "outline"}
                onClick={() => {
                  setGroupView(id);
                  setSelectedEmployees([]);
                  setSelectAllGroupNote("");
                  setExplicitGroupRows([]);
                }}
              >
                {label} ({count})
              </Button>
            ))}
            {employees.data?.groups.groups.map((group) => (
              <Button
                key={group.id}
                type="button"
                size="sm"
                variant={groupView === group.id ? "default" : "outline"}
                onClick={() => {
                  setGroupView(group.id);
                  setSelectedEmployees([]);
                  setSelectAllGroupNote("");
                  setExplicitGroupRows([]);
                }}
              >
                {group.name} ({group.employeeCount})
              </Button>
            ))}
            <Button type="button" size="sm" variant="secondary" onClick={() => {
              setGroupDraft("");
              setCreateGroupOpen(true);
            }}>
              Create Group
            </Button>
          </div>
          {groupView !== "all" && groupView !== "ungrouped" ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => {
                const current = employees.data?.groups.groups.find((group) => group.id === groupView);
                setGroupDraft(current?.name ?? "");
                setRenameOpen(true);
              }}>
                Rename Group
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setDeleteGroupOpen(true)}>
                Delete Group
              </Button>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">Filter by zone</span>
            <FoodZoneFilterSelect value={employeeZoneFilter} onChange={setEmployeeZoneFilter} />
          </div>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setSelectAllGroupNote("");
                setExplicitGroupRows([]);
              }}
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
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  window.location.href = `/api/coupons/employees/export?group=${encodeURIComponent(groupView)}`;
                }}
              >
                Export employees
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
                    onClick={async () => {
                      const response = await fetch(
                        `/api/coupons/employees?group=${encodeURIComponent(groupView)}`
                      );
                      const body = (await response.json()) as { employees?: EmployeeRow[] };
                      const chosen = body.employees ?? [];
                      setExplicitGroupRows(chosen);
                      setSelectedEmployees(chosen.map((row) => row.id));
                      setSelectAllGroupNote(
                        search.trim()
                          ? "Select all in this group includes employees outside the current search."
                          : ""
                      );
                    }}
                  >
                    Select all in group
                  </Button>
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
                {selectAllGroupNote ? (
                  <p className="text-xs text-amber-800">{selectAllGroupNote}</p>
                ) : null}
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
                      <th className="py-2 pr-3 font-medium">Food zone</th>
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
                          <td className="py-3 pr-3">
                            {row.designation}
                            {isOrganizerDesignation(row.designation) ? (
                              <Badge variant="secondary" className="ml-2">
                                Unlimited
                              </Badge>
                            ) : null}
                          </td>
                          <td className="py-3 pr-3">{row.institution}</td>
                          <td className="py-3 pr-3">{row.mobileNumber}</td>
                          <td className="py-3 pr-3">
                            <RecipientFoodZoneSelect
                              value={row.foodZone ?? defaultZoneForRow("employee")}
                              disabled={employeeZoneSaving}
                              onChange={async (zone) => {
                                setEmployeeZoneSaving(true);
                                try {
                                  if (row.recipientId) {
                                    await bulkSetFoodZoneByRecipientIds([row.recipientId], zone);
                                  } else {
                                    await saveRecipientFoodZone({
                                      phone: row.mobileNumber,
                                      foodZone: zone,
                                      name: row.name,
                                      institution: row.institution,
                                      designation: row.designation,
                                      sourceKind: "employee",
                                      sourceEmployeeId: row.id,
                                    });
                                  }
                                  await queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
                                  await queryClient.invalidateQueries({ queryKey: ["coupon-universities"] });
                                } catch (error) {
                                  toast.error(
                                    error instanceof Error ? error.message : "Could not save zone"
                                  );
                                } finally {
                                  setEmployeeZoneSaving(false);
                                }
                              }}
                            />
                          </td>
                          <td className="py-3 pr-3 max-w-md">
                            <CompactCouponStatus issuance={row.issuance} sharedMobile={row.sharedMobile} />
                            {shared && row.issuance ? (
                              <p className="mt-1 text-xs text-amber-700">
                                Shared identity: {row.issuance.recipientName}, {row.issuance.institution}.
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <RecipientFoodZoneSelect value={employeeBulkZone} onChange={setEmployeeBulkZone} />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={employeeZoneSaving || visibleSelectedIds.length === 0}
                    onClick={async () => {
                      const chosen = employeeRows.filter((row) => visibleSelectedIds.includes(row.id));
                      setEmployeeZoneSaving(true);
                      try {
                        const ids = chosen
                          .map((row) => row.recipientId)
                          .filter((id): id is string => Boolean(id));
                        if (ids.length > 0) {
                          await bulkSetFoodZoneByRecipientIds(ids, employeeBulkZone);
                        }
                        for (const row of chosen.filter((r) => !r.recipientId)) {
                          await saveRecipientFoodZone({
                            phone: row.mobileNumber,
                            foodZone: employeeBulkZone,
                            name: row.name,
                            institution: row.institution,
                            designation: row.designation,
                            sourceKind: "employee",
                            sourceEmployeeId: row.id,
                          });
                        }
                        await queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
                        toast.success(`Food zone updated for ${chosen.length} employee(s)`);
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Could not update zones");
                      } finally {
                        setEmployeeZoneSaving(false);
                      }
                    }}
                  >
                    Set zone for selected
                  </Button>
                </div>
              </div>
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
                  disabled={employeeSending || dispatchRows.length === 0}
                  onClick={() => setSendConfirm("resend")}
                >
                  Resend
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={dispatchRows.length === 0}
                  onClick={() => setMoveOpen(true)}
                >
                  Move to Group
                </Button>
                <Button
                  type="button"
                  disabled={employeeSending || dispatchRows.length === 0}
                  onClick={() => setSendConfirm("send")}
                >
                  Send
                </Button>
              </div>
              <p className="text-right text-xs text-muted-foreground">
                Processing means WhatsApp accepted the request. Sent, Delivered and Read appear only after WhatsApp confirms them. Resend uses the original coupon.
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

      <Dialog open={createGroupOpen} onOpenChange={setCreateGroupOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Group</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const response = await fetch("/api/coupons/employees/groups", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: groupDraft }),
              });
              const body = (await response.json()) as { error?: string; group?: { id: string } };
              if (!response.ok) {
                toast.error(body.error ?? "Could not create the group");
                return;
              }
              setCreateGroupOpen(false);
              setGroupDraft("");
              if (body.group?.id) setGroupView(body.group.id);
              await queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
            }}
          >
            <Label htmlFor="new-group-name">Group name</Label>
            <Input id="new-group-name" value={groupDraft} onChange={(event) => setGroupDraft(event.target.value)} required />
            <DialogFooter>
              <Button type="submit">Create</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename Group</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const response = await fetch(`/api/coupons/employees/groups/${groupView}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: groupDraft }),
              });
              const body = (await response.json()) as { error?: string };
              if (!response.ok) {
                toast.error(body.error ?? "Could not rename the group");
                return;
              }
              setRenameOpen(false);
              await queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
            }}
          >
            <Input value={groupDraft} onChange={(event) => setGroupDraft(event.target.value)} required />
            <DialogFooter>
              <Button type="submit">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={deleteGroupOpen} onOpenChange={setDeleteGroupOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this group?</AlertDialogTitle>
            <AlertDialogDescription>
              {employees.data?.groups.groups.find((group) => group.id === groupView)?.name} has{" "}
              {employees.data?.groups.groups.find((group) => group.id === groupView)?.employeeCount ?? 0}{" "}
              employees. Employees and their coupons stay in place and move to Ungrouped. Nothing is sent on WhatsApp.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const response = await fetch(`/api/coupons/employees/groups/${groupView}`, { method: "DELETE" });
                if (!response.ok) {
                  toast.error("Could not delete the group");
                  return;
                }
                setGroupView("ungrouped");
                setSelectedEmployees([]);
                await queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
              }}
            >
              Delete group
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move to Group</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const response = await fetch("/api/coupons/employees/move", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  employeeIds: dispatchRows.map((row) => row.id),
                  groupId: moveTarget === "ungrouped" ? null : moveTarget,
                }),
              });
              const body = (await response.json()) as { error?: string };
              if (!response.ok) {
                toast.error(body.error ?? "Could not move employees");
                return;
              }
              setMoveOpen(false);
              setSelectedEmployees([]);
              await queryClient.invalidateQueries({ queryKey: ["coupon-employees"] });
            }}
          >
            <select
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={moveTarget}
              onChange={(event) => setMoveTarget(event.target.value)}
            >
              <option value="ungrouped">Ungrouped</option>
              {employees.data?.groups.groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
            <DialogFooter>
              <Button type="submit">Move {dispatchRows.length}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={sendConfirm !== null} onOpenChange={(open) => !open && setSendConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{sendConfirm === "resend" ? "Resend coupons?" : "Send coupons?"}</AlertDialogTitle>
            <AlertDialogDescription>
              Event {CURRENT_EVENT_ID}. View {groupView}. {dispatchRows.length} recipients. Coupons are issued only if needed, then sent on WhatsApp.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-48 overflow-y-auto text-sm">
            {dispatchRows.map((row) => (
                <li key={row.id}>
                  {row.name} · {row.mobileNumber}
                </li>
              ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const mode = sendConfirm ?? "send";
                setSendConfirm(null);
                void deliverEmployees(mode);
              }}
            >
              Confirm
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
            {!editingId && (groupView === "all" || groupView === "ungrouped") ? (
              <div className="space-y-1">
                <Label htmlFor="employee-group">Group</Label>
                <select
                  id="employee-group"
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  value={form.groupId ?? ""}
                  onChange={(event) => setForm({ ...form, groupId: event.target.value })}
                >
                  <option value="">Ungrouped</option>
                  {employees.data?.groups.groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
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
