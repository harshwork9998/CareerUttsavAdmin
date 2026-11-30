"use client";

import { useState } from "react";
import { Check, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { ColumnDef } from "@/components/shared";
import {
  CONSOLIDATED_PARTIAL_EXPORT_HEADERS,
  consolidatedPartialExportRow,
  type ConsolidatedPartialRegistration,
} from "@/lib/partial-registration-consolidation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const PARTIAL_REGISTRATIONS_TAB = {
  id: "partial",
  label: "Partial Registrations",
} as const;

export {
  CONSOLIDATED_PARTIAL_EXPORT_HEADERS as PARTIAL_REGISTRATION_EXPORT_HEADERS,
  consolidatedPartialExportRow as partialRegistrationExportRow,
};

function PartialRemarksCell({
  row,
  onSave,
}: {
  row: ConsolidatedPartialRegistration;
  onSave: (key: string, remarks: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(row.remarks);
  const [saving, setSaving] = useState(false);

  const dirty = draft !== row.remarks;

  return (
    <div className="flex min-w-[180px] items-center gap-1">
      <Input
        className="h-8 text-xs"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Add remarks…"
        disabled={saving}
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-8 w-8 shrink-0"
        disabled={!dirty || saving}
        aria-label="Save remarks"
        onClick={() => {
          setSaving(true);
          void onSave(row.consolidationKey, draft)
            .then(() => toast.success("Remarks saved"))
            .catch(() => toast.error("Could not save remarks"))
            .finally(() => setSaving(false));
        }}
      >
        {saving ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Check className="h-3.5 w-3.5" />
        )}
      </Button>
    </div>
  );
}

export function buildPartialRegistrationColumns(options: {
  onSaveRemarks: (key: string, remarks: string) => Promise<void>;
  onDismiss?: (row: ConsolidatedPartialRegistration) => void;
  canDismiss?: boolean;
}): ColumnDef<ConsolidatedPartialRegistration, unknown>[] {
  const text = (
    key: keyof ConsolidatedPartialRegistration,
    header: string
  ): ColumnDef<ConsolidatedPartialRegistration, unknown> => ({
    accessorKey: key,
    header,
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-sm">{row.original[key]}</span>
    ),
  });

  const columns: ColumnDef<ConsolidatedPartialRegistration, unknown>[] = [
    text("startedOn", "Started On"),
    {
      accessorKey: "passId",
      header: "Pass ID",
      cell: ({ row }) => (
        <span className="whitespace-nowrap font-mono text-sm">
          {row.original.passId}
        </span>
      ),
    },
    {
      accessorKey: "source",
      header: "Source",
      cell: ({ row }) => (
        <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium">
          {row.original.source}
        </span>
      ),
    },
    text("name", "Name"),
    text("phone", "Contact Number"),
    text("email", "Email"),
    text("classLabel", "Class"),
    text("city", "City"),
    text("lastStep", "Last Step"),
    text("lastActivity", "Last Activity"),
    text("status", "Status"),
    {
      id: "remarks",
      header: "Remarks",
      cell: ({ row }) => (
        <PartialRemarksCell row={row.original} onSave={options.onSaveRemarks} />
      ),
    },
  ];

  if (options.canDismiss && options.onDismiss) {
    columns.push({
      id: "dismiss",
      header: "",
      cell: ({ row }) => (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-destructive hover:text-destructive"
          aria-label="Dismiss partial registration"
          onClick={() => options.onDismiss?.(row.original)}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      ),
    });
  }

  return columns;
}