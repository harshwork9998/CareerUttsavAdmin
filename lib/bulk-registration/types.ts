export type BulkPreviewCounts = {
  totalRows: number;
  validRows: number;
  rejectedRows: number;
  existingMobileDuplicates: number;
  existingEmailDuplicates: number;
  inFileMobileDuplicates: number;
  inFileEmailDuplicates: number;
  invalidMobiles: number;
  missingMandatory: number;
  missingSeminars: number;
  tooManySeminars: number;
  invalidSeminarValues: number;
  otherFailures: number;
};

export type BulkPreviewRow = {
  excelRowNumber: number;
  reasons: string[];
  cells: Record<string, string>;
};

export type BulkPreview = {
  counts: BulkPreviewCounts;
  rejected: BulkPreviewRow[];
  validSample: Array<{ excelRowNumber: number; studentName: string; mobile: string }>;
};

export type BulkImportProgress = {
  id: string;
  status: "IMPORTING" | "COMPLETED" | "FAILED";
  totalRows: number;
  successCount: number;
  rejectedCount: number;
  pendingCount: number;
  lastError: string | null;
};

export type BulkImportHistoryItem = {
  id: string;
  eventId: string;
  eventTitle: string;
  fileName: string;
  status: "IMPORTING" | "COMPLETED" | "FAILED";
  totalRows: number;
  successCount: number;
  rejectedCount: number;
  sendEmail: boolean;
  createdAt: string;
  completedAt: string | null;
  createdByName: string;
};
