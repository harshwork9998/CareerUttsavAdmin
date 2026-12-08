import { randomBytes } from "node:crypto";
import {
  existsSync,
  readFileSync,
  renameSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import path from "node:path";

import type { ReconciliationManifest } from "./types";

function manifestDir(manifestPath: string): string {
  const dir = path.dirname(manifestPath);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function writeAtomicJson(targetPath: string, payload: ReconciliationManifest): void {
  manifestDir(targetPath);
  const tempPath = `${targetPath}.${randomBytes(6).toString("hex")}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  renameSync(tempPath, targetPath);
}

export function pendingManifestPath(manifestOut: string): string {
  return `${manifestOut}.pending`;
}

export function persistPendingManifest(
  manifestOut: string,
  manifest: ReconciliationManifest
): string {
  const pendingPath = pendingManifestPath(manifestOut);
  if (existsSync(manifestOut)) {
    const existing = readFileSync(manifestOut, "utf8");
    const parsed = JSON.parse(existing) as ReconciliationManifest;
    if (parsed.commitStatus === "committed") {
      throw new Error(
        `Refusing to overwrite an existing committed manifest at ${manifestOut}`
      );
    }
  }
  writeAtomicJson(pendingPath, { ...manifest, commitStatus: "pending" });
  return pendingPath;
}

export function finalizeCommittedManifest(
  manifestOut: string,
  manifest: ReconciliationManifest
): void {
  const pendingPath = pendingManifestPath(manifestOut);
  writeAtomicJson(manifestOut, { ...manifest, commitStatus: "committed" });
  if (existsSync(pendingPath)) {
    writeAtomicJson(pendingPath, { ...manifest, commitStatus: "committed" });
  }
}

export function markManifestApplyFailed(manifestOut: string, _reason: string): void {
  const pendingPath = pendingManifestPath(manifestOut);
  if (!existsSync(pendingPath)) return;
  const parsed = JSON.parse(readFileSync(pendingPath, "utf8")) as ReconciliationManifest;
  writeAtomicJson(pendingPath, {
    ...parsed,
    commitStatus: "apply_failed_uncommitted",
  });
}

export function readManifestForRollback(manifestPath: string): ReconciliationManifest {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as ReconciliationManifest;
  if (manifest.version !== 1) {
    throw new Error("Unsupported manifest version");
  }
  if (manifest.commitStatus !== "committed") {
    throw new Error(
      `Rollback requires a committed manifest (status=${manifest.commitStatus ?? "unknown"})`
    );
  }
  return manifest;
}