import { beforeEach, describe, expect, it, vi } from "vitest";

import type { WhatsAppConversationState } from "@/lib/server/whatsapp/registration-conversation";

const claimMock = vi.fn();
const markProcessedMock = vi.fn();
const loadConversationMock = vi.fn();
const saveConversationMock = vi.fn();
const deleteExpiredMock = vi.fn();
const getSeminarsMock = vi.fn();
const getCatalogMock = vi.fn();
const dispatchMock = vi.fn();
const processTurnMock = vi.fn();

vi.mock("@/lib/server/whatsapp/whatsapp-inbound-message-store", () => ({
  claimWhatsAppInboundMessage: (...args: unknown[]) => claimMock(...args),
  markWhatsAppInboundMessageProcessed: (...args: unknown[]) =>
    markProcessedMock(...args),
}));

vi.mock("@/lib/server/whatsapp/whatsapp-conversation-store", () => ({
  loadWhatsAppConversationTurnContext: (...args: unknown[]) =>
    loadConversationMock(...args),
  saveWhatsAppConversationState: (...args: unknown[]) =>
    saveConversationMock(...args),
  deleteExpiredWhatsAppConversation: (...args: unknown[]) =>
    deleteExpiredMock(...args),
}));

const getEventArtworkSeminarsMock = vi.fn();

vi.mock("@/lib/server/whatsapp/whatsapp-seminar-context", () => ({
  getWhatsAppSeminarOptions: (...args: unknown[]) => getSeminarsMock(...args),
  getWhatsAppEventArtworkSeminarOptions: (...args: unknown[]) =>
    getEventArtworkSeminarsMock(...args),
  getWhatsAppSeminarDayCatalog: (...args: unknown[]) => getCatalogMock(...args),
}));

vi.mock("@/lib/server/whatsapp/whatsapp-bot-dispatcher", () => ({
  dispatchWhatsAppBotActions: (...args: unknown[]) => dispatchMock(...args),
}));

vi.mock("@/lib/server/whatsapp/whatsapp-registration-duplicate-flow", () => ({
  processWhatsAppRegistrationConversationTurnAsync: (...args: unknown[]) =>
    processTurnMock(...args),
}));

vi.mock("@/lib/server/registration-service", () => ({
  getRegistrationForApi: vi.fn(),
}));

vi.mock("@/lib/server/whatsapp/whatsapp-registration-completion", () => ({
  completeWhatsAppRegistrationForConversation: vi.fn(),
}));

const replyToFoodCouponKeyword = vi.hoisted(() => vi.fn());
const handleInboundOptOutIfNeededMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/coupons/retrieve", () => ({
  replyToFoodCouponKeyword: (...args: unknown[]) => replyToFoodCouponKeyword(...args),
}));
vi.mock("@/lib/server/whatsapp/campaign-opt-out-handler", () => ({
  handleInboundOptOutIfNeeded: (...args: unknown[]) =>
    handleInboundOptOutIfNeededMock(...args),
}));

vi.mock("@/lib/server/coupons/delivery-webhook", () => ({
  applyCouponDeliveryStatus: vi.fn(async () => false),
}));

import { REGISTRATION_INTERACTIVE_IDS } from "@/lib/server/whatsapp/registration-interactive-ids";
import { WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT } from "@/lib/server/whatsapp/whatsapp-template-quick-reply";
import { processVerifiedWhatsAppWebhook } from "@/lib/server/whatsapp/whatsapp-webhook-processor";
import { completeWhatsAppRegistrationForConversation } from "@/lib/server/whatsapp/whatsapp-registration-completion";
import { getRegistrationForApi } from "@/lib/server/registration-service";

const baseConversation: WhatsAppConversationState = {
  waId: "919876543210",
  status: "ACTIVE",
  currentStep: "AWAITING_EMAIL",
  studentName: "Aarav Sharma",
  email: null,
  classLabel: null,
  gender: null,
  board: null,
  interestedStream: null,
  college: null,
  city: null,
  selectedSeminarIds: [],
  completedRegistrationId: null,
};

function buildTextWebhook(messageId: string, body: string) {
  return buildWebhookMessage(messageId, {
    type: "text",
    text: { body },
  });
}

function buildTemplateButtonWebhook(
  messageId: string,
  button: { text: string; payload: string }
) {
  return buildWebhookMessage(messageId, {
    type: "button",
    button,
  });
}

function buildInteractiveButtonWebhook(
  messageId: string,
  buttonReply: { id: string; title: string }
) {
  return buildWebhookMessage(messageId, {
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: buttonReply,
    },
  });
}

function buildWebhookMessage(
  messageId: string,
  message: Record<string, unknown>
) {
  return JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            value: {
              messaging_product: "whatsapp",
              messages: [
                {
                  from: "919876543210",
                  id: messageId,
                  timestamp: "1504902988",
                  ...message,
                },
              ],
            },
            field: "messages",
          },
        ],
      },
    ],
  });
}

describe("whatsapp webhook processor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    claimMock.mockResolvedValue("new");
    markProcessedMock.mockResolvedValue(undefined);
    loadConversationMock.mockResolvedValue({
      conversation: null,
      previousActivityAt: null,
      lastInboundAt: null,
    });
    saveConversationMock.mockImplementation(async (state: WhatsAppConversationState) => state);
    deleteExpiredMock.mockResolvedValue(false);
    getSeminarsMock.mockResolvedValue([{ id: "sem-001", title: "AI Careers" }]);
    getEventArtworkSeminarsMock.mockResolvedValue([
      { id: "sem-001", title: "AI Careers" },
    ]);
    getCatalogMock.mockResolvedValue({
      day1: [],
      day2: [],
      day1Date: null,
      day2Date: null,
    });
    replyToFoodCouponKeyword.mockResolvedValue(undefined);
    handleInboundOptOutIfNeededMock.mockResolvedValue(false);
    vi.mocked(getRegistrationForApi).mockResolvedValue(null);
    processTurnMock.mockResolvedValue({
      conversation: {
        ...baseConversation,
        status: "READY_TO_REGISTER",
        currentStep: "READY_TO_REGISTER",
      },
      actions: [],
      refreshExpiry: true,
    });
    vi.mocked(completeWhatsAppRegistrationForConversation).mockResolvedValue({
      status: "SUCCESS",
      actions: [{ type: "TEXT", body: "done" }],
      conversation: {
        ...baseConversation,
        status: "COMPLETED",
        currentStep: "COMPLETED",
        completedRegistrationId: "reg-001",
      },
    });
  });

  it("deduplicates repeated Meta messageId without mutating conversation twice", async () => {
    claimMock.mockResolvedValueOnce("new").mockResolvedValueOnce("duplicate");
    const rawBody = buildTextWebhook("wamid.duplicate-test", "aarav@example.com");

    await processVerifiedWhatsAppWebhook(rawBody);
    await processVerifiedWhatsAppWebhook(rawBody);

    expect(processTurnMock).toHaveBeenCalledTimes(1);
    expect(saveConversationMock).toHaveBeenCalledTimes(2);
    expect(markProcessedMock).toHaveBeenCalledTimes(1);
  });

  it("ignores unsupported message types without conversation mutation", async () => {
    const rawBody = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                messaging_product: "whatsapp",
                messages: [
                  {
                    from: "919876543210",
                    id: "wamid.audio",
                    timestamp: "1504902988",
                    type: "audio",
                  },
                ],
              },
              field: "messages",
            },
          ],
        },
      ],
    });

    await processVerifiedWhatsAppWebhook(rawBody);

    expect(processTurnMock).not.toHaveBeenCalled();
    expect(saveConversationMock).not.toHaveBeenCalled();
    expect(markProcessedMock).toHaveBeenCalledWith("wamid.audio");
  });

  it("does not enter the conversation engine for status-only payloads", async () => {
    const rawBody = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                messaging_product: "whatsapp",
                statuses: [
                  {
                    id: "wamid.status",
                    status: "delivered",
                    timestamp: "1504902988",
                    recipient_id: "919876543210",
                  },
                ],
              },
              field: "messages",
            },
          ],
        },
      ],
    });

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    await processVerifiedWhatsAppWebhook(rawBody);

    expect(claimMock).not.toHaveBeenCalled();
    expect(processTurnMock).not.toHaveBeenCalled();
    expect(dispatchMock).not.toHaveBeenCalled();
    expect(
      infoSpy.mock.calls.some(
        (call) =>
          call[0] === "[whatsapp-webhook] delivery status" &&
          call[1]?.status === "delivered"
      )
    ).toBe(true);
    infoSpy.mockRestore();
  });

  it("does not send a coupon or start registration when coupons are disabled", async () => {
    process.env.FOOD_COUPONS_ENABLED = "false";
    replyToFoodCouponKeyword.mockClear();
    processTurnMock.mockClear();
    try {
      await processVerifiedWhatsAppWebhook(buildTextWebhook("wamid.lunch-off", "LUNCH"));
      expect(replyToFoodCouponKeyword).not.toHaveBeenCalled();
      expect(processTurnMock).not.toHaveBeenCalled();
    } finally {
      delete process.env.FOOD_COUPONS_ENABLED;
    }
  });

  it("returns a food coupon without starting registration", async () => {
    await processVerifiedWhatsAppWebhook(buildTextWebhook("wamid.lunch", "  Lunch  "));
    expect(replyToFoodCouponKeyword).toHaveBeenCalledWith({
      waId: "919876543210",
      meal: "lunch",
    });
    expect(processTurnMock).not.toHaveBeenCalled();
    expect(saveConversationMock).not.toHaveBeenCalled();
  });

  it("leaves lunch to an in-progress registration step", async () => {
    loadConversationMock.mockResolvedValue({
      conversation: baseConversation,
      previousActivityAt: null,
      lastInboundAt: null,
    });
    await processVerifiedWhatsAppWebhook(buildTextWebhook("wamid.lunch-name", "lunch"));
    expect(replyToFoodCouponKeyword).not.toHaveBeenCalled();
    expect(processTurnMock).toHaveBeenCalledOnce();
  });

  it("processes a text message through the conversation engine", async () => {
    processTurnMock.mockResolvedValue({
      conversation: baseConversation,
      actions: [{ type: "TEXT", body: "Please enter your email address." }],
      refreshExpiry: true,
    });
    await processVerifiedWhatsAppWebhook(
      buildTextWebhook("wamid.text", "aarav@example.com")
    );

    expect(claimMock).toHaveBeenCalledWith({
      messageId: "wamid.text",
      waId: "919876543210",
      messageType: "text",
    });
    expect(processTurnMock).toHaveBeenCalledOnce();
    expect(saveConversationMock).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ touchLastInboundAt: true })
    );
    expect(dispatchMock).toHaveBeenCalledWith(
      "919876543210",
      expect.any(Array)
    );
    expect(markProcessedMock).toHaveBeenCalledWith("wamid.text");
  });

  it("invokes registration completion when conversation becomes READY_TO_REGISTER", async () => {
    await processVerifiedWhatsAppWebhook(
      buildTextWebhook("wamid.ready", "finish")
    );
    expect(completeWhatsAppRegistrationForConversation).toHaveBeenCalledWith(
      "919876543210"
    );
  });

  it("routes manually typed Register Now through the conversation engine", async () => {
    await processVerifiedWhatsAppWebhook(
      buildTextWebhook("wamid.register-typed", WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT)
    );
    expect(processTurnMock).toHaveBeenCalledWith(
      expect.objectContaining({
        message: { text: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT },
      })
    );
  });

  it("routes template Register Now button text through the conversation engine", async () => {
    await processVerifiedWhatsAppWebhook(
      buildTemplateButtonWebhook("wamid.template-register-text", {
        text: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
        payload: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
      })
    );
    expect(claimMock).toHaveBeenCalledWith({
      messageId: "wamid.template-register-text",
      waId: "919876543210",
      messageType: "button",
    });
    expect(processTurnMock).toHaveBeenCalledWith(
      expect.objectContaining({
        message: { text: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT },
      })
    );
  });

  it("routes a recognised registration button payload through the conversation engine", async () => {
    await processVerifiedWhatsAppWebhook(
      buildTemplateButtonWebhook("wamid.template-register-payload", {
        text: "Tap to continue",
        payload: "register_now",
      })
    );
    expect(processTurnMock).toHaveBeenCalledWith(
      expect.objectContaining({
        message: { text: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT },
      })
    );
  });

  it("preserves interactive Let's Go button replies", async () => {
    await processVerifiedWhatsAppWebhook(
      buildInteractiveButtonWebhook("wamid.interactive-start", {
        id: REGISTRATION_INTERACTIVE_IDS.START,
        title: "Let's Go →",
      })
    );
    expect(processTurnMock).toHaveBeenCalledWith(
      expect.objectContaining({
        message: {
          interactiveId: REGISTRATION_INTERACTIVE_IDS.START,
        },
      })
    );
  });

  it("ignores unknown template button payloads without conversation processing", async () => {
    await processVerifiedWhatsAppWebhook(
      buildTemplateButtonWebhook("wamid.unknown-template", {
        text: "View brochure",
        payload: "brochure_view",
      })
    );
    expect(processTurnMock).not.toHaveBeenCalled();
    expect(markProcessedMock).toHaveBeenCalledWith("wamid.unknown-template");
  });

  it("deduplicates repeated template button deliveries", async () => {
    claimMock.mockResolvedValueOnce("new").mockResolvedValueOnce("duplicate");
    const rawBody = buildTemplateButtonWebhook("wamid.dup-button", {
      text: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
      payload: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
    });
    await processVerifiedWhatsAppWebhook(rawBody);
    await processVerifiedWhatsAppWebhook(rawBody);
    expect(processTurnMock).toHaveBeenCalledTimes(1);
  });

  it("routes template quick replies for incomplete registrations", async () => {
    loadConversationMock.mockResolvedValue({
      conversation: baseConversation,
      previousActivityAt: null,
      lastInboundAt: null,
    });
    await processVerifiedWhatsAppWebhook(
      buildTemplateButtonWebhook("wamid.incomplete", {
        text: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
        payload: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
      })
    );
    expect(processTurnMock).toHaveBeenCalledWith(
      expect.objectContaining({
        conversation: baseConversation,
        message: { text: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT },
      })
    );
  });

  it("routes template quick replies for completed registrations through the turn engine", async () => {
    const completedConversation: WhatsAppConversationState = {
      ...baseConversation,
      status: "COMPLETED",
      currentStep: "COMPLETED",
      completedRegistrationId: "reg-done",
    };
    loadConversationMock.mockResolvedValue({
      conversation: completedConversation,
      previousActivityAt: null,
      lastInboundAt: null,
    });
    await processVerifiedWhatsAppWebhook(
      buildTemplateButtonWebhook("wamid.completed", {
        text: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
        payload: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
      })
    );
    expect(processTurnMock).toHaveBeenCalledWith(
      expect.objectContaining({
        conversation: completedConversation,
        message: { text: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT },
      })
    );
  });

  it("records opt-out template quick replies without conversation processing", async () => {
    handleInboundOptOutIfNeededMock.mockResolvedValueOnce(true);
    await processVerifiedWhatsAppWebhook(
      buildTemplateButtonWebhook("wamid.optout", {
        text: "STOP",
        payload: "STOP",
      })
    );
    expect(handleInboundOptOutIfNeededMock).toHaveBeenCalledWith({
      waId: "919876543210",
      text: "STOP",
    });
    expect(processTurnMock).not.toHaveBeenCalled();
    expect(markProcessedMock).toHaveBeenCalledWith("wamid.optout");
  });

  it("does not log full phone numbers or message bodies", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    await processVerifiedWhatsAppWebhook(
      buildTextWebhook("wamid.privacy", "secret-body-text")
    );
    const serialized = JSON.stringify(infoSpy.mock.calls);
    expect(serialized).not.toContain("secret-body-text");
    expect(serialized).not.toContain("919876543210");
    infoSpy.mockRestore();
  });
});
