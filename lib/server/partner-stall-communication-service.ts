import { sendEmail, type SendEmailResult } from "@/lib/email";
import { resolveEventPartnerships } from "@/lib/partner-event-config";
import {
  enrichStallAllocations,
  stallAllocationFingerprint,
} from "@/lib/partner-stall-allocation";
import { BENGALURU_2026_EVENT_ID } from "@/lib/partner-stall-fabrication";
import {
  buildStallAllocationEmailDraft,
  STALL_ALLOCATION_EMAIL_SUBJECT,
} from "@/lib/server/partner-stall-allocation-email-template";
import {
  normalizeEmailSubject,
  parseRecipientEmailList,
  sanitizePartnerEmailHtml,
} from "@/lib/server/partner-email-html-sanitize";
import {
  createPartnerCommunicationLogStore,
  type PartnerCommunicationLogStore,
} from "@/lib/server/partner-communication-log";
import {
  PARTNER_EMAIL_LOGO_CID,
  loadPartnerEmailLogo,
} from "@/lib/server/partner-email-layout";
import {
  findAcceptedStallSendByIdempotencyKey,
  runStallSendSingleflight,
  stallSendGuardKey,
  type StallSendResult,
} from "@/lib/server/partner-stall-send-guard";
import type { Partner } from "@/types";

type SendMail = typeof sendEmail;

function recipientFor(partner: Partner): string {
  return (
    partner.portalInviteEmail?.trim() ||
    partner.primaryContact?.email?.trim() ||
    ""
  );
}

function partnershipForEvent(partner: Partner, eventId: string) {
  return resolveEventPartnerships(partner).find((row) => row.eventId === eventId);
}

function stallsForEvent(partner: Partner, eventId: string) {
  const partnership = partnershipForEvent(partner, eventId);
  if (!partnership) return [];
  return enrichStallAllocations(
    partnership,
    partnership.stallAllocations ?? []
  );
}

export function stallCommunicationFingerprintForPartner(
  partner: Partner,
  eventId = BENGALURU_2026_EVENT_ID
): string {
  const partnership = partnershipForEvent(partner, eventId);
  if (!partnership) return `${eventId}::`;
  return stallAllocationFingerprint(
    eventId,
    partnership.stallAllocations ?? []
  );
}

export async function buildStallCommunicationComposerDraft(input: {
  partner: Partner;
  eventId?: string;
}): Promise<
  | {
      ok: true;
      subject: string;
      html: string;
      text: string;
      defaultRecipients: string[];
      allocationFingerprint: string;
      partnerUpdatedAt: string;
      fasciaName: string;
    }
  | { ok: false; error: string }
> {
  const eventId = input.eventId ?? BENGALURU_2026_EVENT_ID;
  const stalls = stallsForEvent(input.partner, eventId);
  if (stalls.length === 0) {
    return {
      ok: false,
      error: "Save at least one stall allocation before sending stall communication.",
    };
  }
  const logo = await loadPartnerEmailLogo();
  const draft = buildStallAllocationEmailDraft({
    institutionName: input.partner.name,
    fasciaName: input.partner.portalFasciaName,
    stalls,
    includeLogo: Boolean(logo),
  });
  const defaultRecipient = recipientFor(input.partner);
  return {
    ok: true,
    subject: draft.subject,
    html: draft.html,
    text: draft.text,
    defaultRecipients: defaultRecipient ? [defaultRecipient.toLowerCase()] : [],
    allocationFingerprint: stallCommunicationFingerprintForPartner(
      input.partner,
      eventId
    ),
    partnerUpdatedAt: input.partner.updatedAt,
    fasciaName: input.partner.portalFasciaName?.trim() ?? "",
  };
}

async function deliver(input: {
  to: string[];
  subject: string;
  html: string;
  text: string;
  send: SendMail;
  logo: string | null;
}): Promise<SendEmailResult> {
  const attachments = input.logo
    ? [
        {
          filename: "career-uttsav-logo.png",
          content: input.logo,
          contentId: PARTNER_EMAIL_LOGO_CID,
        },
      ]
    : undefined;

  return input.send({
    to: input.to.join(", "),
    subject: input.subject,
    html: input.html,
    text: input.text,
    attachments,
  });
}

export async function sendStallAllocationCommunication(input: {
  partner: Partner;
  eventId?: string;
  subject: string;
  html: string;
  text?: string;
  recipients: string;
  allocationFingerprint: string;
  partnerUpdatedAt: string;
  sendIdempotencyKey: string;
  store?: PartnerCommunicationLogStore;
  send?: SendMail;
}): Promise<StallSendResult> {
  const eventId = input.eventId ?? BENGALURU_2026_EVENT_ID;
  const store = input.store ?? createPartnerCommunicationLogStore();
  const send = input.send ?? sendEmail;
  const idempotencyKey = input.sendIdempotencyKey?.trim();
  if (!idempotencyKey) {
    return { ok: false, error: "Missing send idempotency key." };
  }

  const guardKey = stallSendGuardKey({
    partnerId: input.partner.id,
    eventId,
    sendIdempotencyKey: idempotencyKey,
  });

  return runStallSendSingleflight(guardKey, async () => {
    const prior = findAcceptedStallSendByIdempotencyKey(
      await store.listForPartner(input.partner.id),
      idempotencyKey
    );
    if (prior?.messageId) {
      return { ok: true, messageId: prior.messageId, deduplicated: true };
    }

    const currentFingerprint = stallCommunicationFingerprintForPartner(
      input.partner,
      eventId
    );
    if (currentFingerprint !== input.allocationFingerprint) {
      return {
        ok: false,
        error:
          "Stall allocation changed since this draft was opened. Close the composer, save the partner, and open it again.",
      };
    }
    if (input.partner.updatedAt !== input.partnerUpdatedAt) {
      return {
        ok: false,
        error:
          "Partner record changed since this draft was opened. Refresh and review before sending.",
      };
    }
    if (stallsForEvent(input.partner, eventId).length === 0) {
      return {
        ok: false,
        error: "A saved stall allocation is required before sending.",
      };
    }

    let subject: string;
    let to: string[];
    let html: string;
    try {
      subject = normalizeEmailSubject(input.subject);
      to = parseRecipientEmailList(input.recipients);
      html = sanitizePartnerEmailHtml(input.html);
      if (!html.includes("<table")) {
        return { ok: false, error: "Email HTML layout looks incomplete." };
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Invalid email input.",
      };
    }

    const logo = await loadPartnerEmailLogo();
    let result: SendEmailResult;
    try {
      result = await deliver({
        to,
        subject,
        html,
        text: input.text?.trim() || subject,
        send,
        logo,
      });
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Email could not be sent.",
      };
    }

    if (!result.ok || result.outcome !== "accepted") {
      return {
        ok: false,
        error: result.ok ? "Email was not accepted by the provider." : result.error,
      };
    }

    try {
      await store.append({
        partnerId: input.partner.id,
        eventId,
        communicationType: "STALL_ALLOCATION_COMMUNICATION",
        triggerType: "MANUAL",
        sentAt: new Date().toISOString(),
        recipientEmail: to.join(", "),
        messageId: result.id,
        metadata: {
          allocationFingerprint: input.allocationFingerprint,
          emailSubject: subject,
          htmlSnapshot: html.slice(0, 120_000),
          sendIdempotencyKey: idempotencyKey,
        },
      });
    } catch {
      return {
        ok: true,
        messageId: result.id,
        historyPersisted: false,
        warning:
          "The email was accepted by the mail provider, but communication history could not be saved. Check the recipient inbox before resending.",
      };
    }

    return { ok: true, messageId: result.id, historyPersisted: true };
  });
}

export function defaultStallCommunicationSubject(): string {
  return STALL_ALLOCATION_EMAIL_SUBJECT;
}