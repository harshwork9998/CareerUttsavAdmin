import { describe, expect, it, vi } from "vitest";

import { buildStallAllocationEmailDraft } from "@/lib/server/partner-stall-allocation-email-template";
import {
  buildStallCommunicationComposerDraft,
  sendStallAllocationCommunication,
} from "@/lib/server/partner-stall-communication-service";
import { createMemoryPartnerCommunicationLogStore } from "@/lib/server/partner-communication-log";
import { sanitizePartnerEmailHtml } from "@/lib/server/partner-email-html-sanitize";
import { resetStallSendGuardForTests } from "@/lib/server/partner-stall-send-guard";
import type { Partner } from "@/types";

function partnerWithTwoStalls(): Partner {
  const base = partnerWithStall();
  return {
    ...base,
    id: "p-two-stalls",
    name: "Sample Multi-Stall Partner",
    portalFasciaName: "SAMPLE FASCIA BRANDING",
    eventPartnerships: [
      {
        eventId: "evt-001",
        deliverables: [
          {
            id: "d1",
            key: "stallSize",
            label: "Stall",
            included: true,
            option: "6 (3x2)",
          },
        ],
        seminarSlotCount: 0,
        stallAllocations: [
          {
            identifier: "SP 15",
            identifierKey: "sp 15",
            resolvedStallSizeOption: "6 (3x2)",
          },
          {
            identifier: "DP 3",
            identifierKey: "dp 3",
            stallSizeOption: "12 (4x3)",
            resolvedStallSizeOption: "12 (4x3)",
          },
        ],
      },
    ],
  };
}

function partnerWithStall(): Partner {
  return {
    id: "p1",
    name: "Demo University",
    city: "Bangalore",
    state: "Karnataka",
    primaryContact: {
      name: "A",
      designation: "",
      phone: "",
      email: "primary@demo.in",
    },
    secondaryContact: {
      name: "",
      designation: "",
      phone: "",
      email: "",
    },
    eventIds: ["evt-001"],
    relationshipOwner: {
      organization: "K2",
      managerName: "",
      managerPhone: "",
      managerEmail: "",
    },
    stage: "Confirmed",
    stageRemarks: [],
    eventPartnerships: [
      {
        eventId: "evt-001",
        deliverables: [
          {
            id: "d1",
            key: "stallSize",
            label: "Stall",
            included: true,
            option: "6 (3x2)",
          },
        ],
        seminarSlotCount: 0,
        stallAllocations: [
          {
            identifier: "EP5",
            identifierKey: "ep5",
            resolvedStallSizeOption: "6 (3x2)",
            fabrication: {
              stallSizeOption: "6 (3x2)",
              dimensionsLabel: "3 × 2 m",
              areaLabel: "6 m²",
              backWall: {
                label: "Back wall",
                widthFt: "10",
                heightFt: "8",
                quantity: 1,
              },
              sideWall: {
                label: "Side wall",
                widthFt: "6.5",
                heightFt: "8",
                quantity: 1,
              },
            },
          },
        ],
      },
    ],
    portalFasciaName: "Demo Fascia",
    portalInviteEmail: "partner@demo.in",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("stall allocation email", () => {
  it("uses one template for multiple stalls with shared logistics and per-stall specs", async () => {
    const partner = partnerWithTwoStalls();
    const draft = await buildStallCommunicationComposerDraft({ partner });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    const { html } = draft;
    expect(html).toContain("SP 15");
    expect(html).toContain("DP 3");
    expect(html).toContain("3 × 2 m");
    expect(html).toContain("4 × 3 m");
    expect(html).toContain("12 m²");
    expect(html).toContain("SAMPLE FASCIA BRANDING");
    expect(html).toContain("Princess Golf, Gate No. 9");
    expect(html).toContain("9:00 AM &ndash; 5:00 PM");
    expect(html).toContain("18th December around 5 PM");
    expect(html).toContain("flex printing, TV");
    expect(html).toContain("Lunch Passes");
    expect(html).toContain("No hard passes will be issued at the event");
    expect(html.match(/Event Details/g)?.length).toBe(1);
    expect(html.match(/Lunch Passes/g)?.length).toBe(1);
  });

  it("renders compact allocation HTML with PDF CTA and CID logo", () => {
    const partner = partnerWithStall();
    const stalls = partner.eventPartnerships![0].stallAllocations!.map((row) => ({
      ...row,
      fabrication: row.fabrication!,
    }));
    const message = buildStallAllocationEmailDraft({
      institutionName: partner.name,
      fasciaName: partner.portalFasciaName,
      stalls,
      includeLogo: true,
    });
    expect(message.subject).toContain("Stall Allocation");
    expect(message.html).toContain("EP5");
    expect(message.html).toContain("Career-Uttsav-Bengaluru-2026-Stall-Layout.pdf");
    expect(message.html).toContain("cid:career-uttsav-logo");
    expect(message.html).not.toContain("base64");
  });

  it("preserves edited subject and sanitized HTML when sending", async () => {
    resetStallSendGuardForTests();
    const partner = partnerWithStall();
    const draft = await buildStallCommunicationComposerDraft({ partner });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;

    const send = vi.fn(async () => ({
      ok: true as const,
      id: "msg-1",
      durationMs: 1,
      outcome: "accepted" as const,
    }));

    const customSubject = "Custom stall subject";
    const customHtml = sanitizePartnerEmailHtml(
      draft.html.replace("EP5", "EP5-EDITED")
    );

    const result = await sendStallAllocationCommunication({
      partner,
      subject: customSubject,
      html: customHtml,
      recipients: "ops@demo.in",
      allocationFingerprint: draft.allocationFingerprint,
      partnerUpdatedAt: draft.partnerUpdatedAt,
      sendIdempotencyKey: "send-key-1",
      send,
      store: createMemoryPartnerCommunicationLogStore(),
    });

    expect(result.ok).toBe(true);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: customSubject,
        html: expect.stringContaining("EP5-EDITED"),
      })
    );
  });

  it("deduplicates repeated sends with the same idempotency key", async () => {
    resetStallSendGuardForTests();
    const partner = partnerWithStall();
    const draft = await buildStallCommunicationComposerDraft({ partner });
    if (!draft.ok) throw new Error("draft");
    const send = vi.fn(async () => ({
      ok: true as const,
      id: "msg-dup",
      durationMs: 1,
      outcome: "accepted" as const,
    }));
    const store = createMemoryPartnerCommunicationLogStore();
    const payload = {
      partner,
      subject: draft.subject,
      html: draft.html,
      recipients: "ops@demo.in",
      allocationFingerprint: draft.allocationFingerprint,
      partnerUpdatedAt: draft.partnerUpdatedAt,
      sendIdempotencyKey: "dup-key",
      send,
      store,
    };
  const first = await sendStallAllocationCommunication(payload);
  const second = await sendStallAllocationCommunication(payload);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.deduplicated).toBe(true);
      expect(second.messageId).toBe(first.messageId);
    }
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("reports success with warning when SMTP accepts but history write fails", async () => {
    resetStallSendGuardForTests();
    const partner = partnerWithStall();
    const draft = await buildStallCommunicationComposerDraft({ partner });
    if (!draft.ok) throw new Error("draft");
    const send = vi.fn(async () => ({
      ok: true as const,
      id: "msg-warn",
      durationMs: 1,
      outcome: "accepted" as const,
    }));
    const store = {
      append: vi.fn(async () => {
        throw new Error("db down");
      }),
      listForPartner: vi.fn(async () => []),
    };
    const result = await sendStallAllocationCommunication({
      partner,
      subject: draft.subject,
      html: draft.html,
      recipients: "ops@demo.in",
      allocationFingerprint: draft.allocationFingerprint,
      partnerUpdatedAt: draft.partnerUpdatedAt,
      sendIdempotencyKey: "warn-key",
      send,
      store,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.messageId).toBe("msg-warn");
      expect(result.historyPersisted).toBe(false);
      expect(result.warning).toMatch(/accepted/i);
    }
  });

  it("strips script tags from editable HTML", () => {
    const cleaned = sanitizePartnerEmailHtml(
      '<table><tr><td>Safe</td></tr></table><script>alert(1)</script>'
    );
    expect(cleaned).not.toContain("<script");
    expect(cleaned).toContain("<table");
  });

  it("rejects incomplete HTML before SMTP", async () => {
    resetStallSendGuardForTests();
    const partner = partnerWithStall();
    const draft = await buildStallCommunicationComposerDraft({ partner });
    if (!draft.ok) throw new Error("draft");
    const send = vi.fn();
    const result = await sendStallAllocationCommunication({
      partner,
      subject: draft.subject,
      html: "<p>Missing tables</p>",
      recipients: "ops@demo.in",
      allocationFingerprint: draft.allocationFingerprint,
      partnerUpdatedAt: draft.partnerUpdatedAt,
      sendIdempotencyKey: "incomplete-html",
      send,
      store: createMemoryPartnerCommunicationLogStore(),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/incomplete/i);
    }
    expect(send).not.toHaveBeenCalled();
  });
});