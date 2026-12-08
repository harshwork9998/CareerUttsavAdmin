export type SeminarMasterRow = {
  id: string;
  title: string;
  panelistSlots?: number | null;
};

export type PreferenceRowSnapshot = {
  id: string;
  registrationId: string;
  registrationNumber: string;
  seminarId: string | null;
  seminarTitle: string;
};

export type RegistrationContext = {
  id: string;
  registrationNumber: string;
  eventId: string;
  kind: string;
  status: string;
  source: string;
};

export type PreferenceInputRow = PreferenceRowSnapshot & {
  registration: RegistrationContext;
};

export type PlanOperation =
  | {
      type: "update";
      rowId: string;
      registrationId: string;
      before: { seminarId: string | null; seminarTitle: string };
      after: { seminarId: string | null; seminarTitle: string };
      reason: string;
    }
  | {
      type: "insert";
      rowId: string;
      registrationId: string;
      after: { seminarId: string; seminarTitle: string };
      reason: string;
    }
  | {
      type: "delete";
      rowId: string;
      registrationId: string;
      before: { seminarId: string | null; seminarTitle: string };
      reason: string;
    };

export type ReconciliationIssue = {
  code: string;
  message: string;
  registrationId?: string;
  registrationNumber?: string;
  preferenceRowId?: string;
};

export type SeminarAssociationCounts = Record<string, number>;

export type ReconciliationPlanReport = {
  eventId: string;
  mode: "dry_run" | "apply" | "rollback";
  confirmedStudentCount: number;
  existingPreferenceRows: number;
  missingSeminarIdCount: number;
  invalidSeminarIdCount: number;
  resolvedAliasCount: number;
  exactTitleMatchCount: number;
  proposedUpdates: PlanOperation[];
  proposedInserts: PlanOperation[];
  proposedDeletes: PlanOperation[];
  fundingCorrectionOperations: PlanOperation[];
  historicalFundingPreserved: number;
  defenceLinkedPreserved: number;
  linkedIdTitleConflicts: ReconciliationIssue[];
  blockingLinkedIdTitleConflicts: ReconciliationIssue[];
  planUniquenessCollisions: ReconciliationIssue[];
  unresolvedPreferences: ReconciliationIssue[];
  ambiguousDefencePreferences: ReconciliationIssue[];
  beforeCountsBySeminarId: SeminarAssociationCounts;
  afterCountsBySeminarId: SeminarAssociationCounts;
  studentsWithoutPreferences: number;
  studentsExceedingThreeBefore: number;
  studentsExceedingThreeAfter: number;
  issues: ReconciliationIssue[];
  fingerprint: string;
  manifestBeforeRows: PreferenceRowSnapshot[];
  manifestAfterRows: PreferenceRowSnapshot[];
};

export type ManifestCommitStatus =
  | "pending"
  | "committed"
  | "apply_failed_uncommitted";

export type ManifestDatabaseDestination = {
  hostname: string;
  port: string;
  database: string;
  supabaseProjectRef: string | null;
  serverPort: number | null;
};

export type ReconciliationManifest = {
  version: 1;
  eventId: string;
  fingerprint: string;
  appliedAt: string;
  commitStatus: ManifestCommitStatus;
  databaseDestination: ManifestDatabaseDestination;
  operations: PlanOperation[];
  beforeRows: PreferenceRowSnapshot[];
  afterRows: PreferenceRowSnapshot[];
};