import type { BulkImportProgress } from "@/lib/bulk-registration/types";

export function bulkImportProgressView(input: {
  id: string;
  status: BulkImportProgress["status"];
  totalRows: number;
  successCount: number;
  rejectedCount: number;
  pendingCount: number;
  lastError: string | null;
  validRows?: number;
  busy?: boolean;
}): BulkImportProgress {
  const validRows =
    typeof input.validRows === "number"
      ? input.validRows
      : input.successCount + input.pendingCount;
  const validationRejected = Math.max(0, input.totalRows - validRows);
  const failedCount = Math.max(0, input.rejectedCount - validationRejected);
  const percent =
    validRows === 0
      ? 100
      : Math.round((input.successCount / validRows) * 1000) / 10;
  return {
    id: input.id,
    status: input.status,
    totalRows: input.totalRows,
    validRows,
    successCount: input.successCount,
    rejectedCount: input.rejectedCount,
    failedCount,
    pendingCount: input.pendingCount,
    percent,
    busy: Boolean(input.busy),
    lastError: input.lastError,
  };
}
