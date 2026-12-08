import { BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL } from "@/lib/partner-stall-fabrication";

/** Minimum signals that the stall allocation email body loaded in the editor. */
export function emailHtmlHasStallLayout(html: string): boolean {
  const normalized = html.toLowerCase();
  return (
    normalized.includes("<table") &&
    normalized.includes("career-uttsav-bengaluru-2026-stall-layout.pdf")
  );
}

export function emailHtmlHasLeakingPreviewAssets(html: string): boolean {
  return /\b(src|href)\s*=\s*["']?(blob:|data:)/i.test(html);
}

export type StallEmailSubmitValidation =
  | { ok: true }
  | { ok: false; reason: string };

export function validateStallEmailSubmitHtml(html: string): StallEmailSubmitValidation {
  const trimmed = html.trim();
  if (!trimmed) {
    return { ok: false, reason: "Email content is missing." };
  }
  if (!emailHtmlHasStallLayout(trimmed)) {
    return {
      ok: false,
      reason:
        "Email HTML layout looks incomplete. Close the composer and open it again to reload the preview.",
    };
  }
  if (emailHtmlHasLeakingPreviewAssets(trimmed)) {
    return {
      ok: false,
      reason: "Remove embedded preview images before sending. Use only the branded email layout.",
    };
  }
  return { ok: true };
}

export function extractPlainTextFromEmailDocument(doc: Document | null | undefined): string {
  if (!doc?.body) return "";
  return doc.body.innerText.replace(/\u00a0/g, " ").replace(/\s+\n/g, "\n").trim();
}

export const STALL_EMAIL_CANONICAL_PDF_URL = BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL;

export function createInitialStallComposerState(): {
  subject: string;
  recipients: string;
  draftHtml: string;
  draftText: string;
  allocationFingerprint: string;
  partnerUpdatedAt: string;
  sendIdempotencyKey: string;
  loadGeneration: number;
  editorReady: boolean;
  loading: boolean;
  error: string | null;
} {
  return {
    subject: "",
    recipients: "",
    draftHtml: "",
    draftText: "",
    allocationFingerprint: "",
    partnerUpdatedAt: "",
    sendIdempotencyKey: "",
    loadGeneration: 0,
    editorReady: false,
    loading: false,
    error: null,
  };
}