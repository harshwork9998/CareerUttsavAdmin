import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  isRegistrationEntryText,
  isTemplateRegistrationQuickReply,
  registrationTextFromTemplateQuickReply,
  resolveTemplateQuickReplyButton,
  WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
} from "@/lib/server/whatsapp/whatsapp-template-quick-reply";
import type { NormalizedWhatsAppMessage } from "@/lib/server/whatsapp/meta-webhook";

function buttonMessage(overrides: Partial<NormalizedWhatsAppMessage>): NormalizedWhatsAppMessage {
  return {
    messageId: "wamid.button",
    waId: "919876543210",
    timestamp: "1",
    type: "button",
    ...overrides,
  };
}

describe("whatsapp template quick reply", () => {
  const originalEnv = process.env.WHATSAPP_TEMPLATE_REGISTRATION_QUICK_REPLY_PAYLOADS;

  beforeEach(() => {
    delete process.env.WHATSAPP_TEMPLATE_REGISTRATION_QUICK_REPLY_PAYLOADS;
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.WHATSAPP_TEMPLATE_REGISTRATION_QUICK_REPLY_PAYLOADS;
    } else {
      process.env.WHATSAPP_TEMPLATE_REGISTRATION_QUICK_REPLY_PAYLOADS = originalEnv;
    }
  });

  it("recognises registration entry text including Register Now", () => {
    expect(isRegistrationEntryText("Register Now")).toBe(true);
    expect(isRegistrationEntryText("register")).toBe(true);
    expect(isRegistrationEntryText("hello")).toBe(true);
    expect(isRegistrationEntryText("random question")).toBe(false);
  });

  it("matches template registration by visible text and configured payloads", () => {
    expect(
      isTemplateRegistrationQuickReply({
        buttonText: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
        buttonPayload: "unrelated",
      })
    ).toBe(true);
    expect(
      isTemplateRegistrationQuickReply({
        buttonText: "Other",
        buttonPayload: "register_now",
      })
    ).toBe(true);
    expect(
      isTemplateRegistrationQuickReply({
        buttonText: "Brochure",
        buttonPayload: "brochure_ack",
      })
    ).toBe(false);
  });

  it("uses additional payloads from environment configuration", () => {
    process.env.WHATSAPP_TEMPLATE_REGISTRATION_QUICK_REPLY_PAYLOADS =
      "custom-register-payload";
    expect(
      isTemplateRegistrationQuickReply({
        buttonText: "Tap",
        buttonPayload: "custom-register-payload",
      })
    ).toBe(true);
  });

  it("maps registration quick replies to the same visible entry text", () => {
    expect(
      registrationTextFromTemplateQuickReply({
        buttonText: WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
        buttonPayload: "register_now",
      })
    ).toBe(WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT);
  });

  it("resolves opt-out template buttons", () => {
    expect(
      resolveTemplateQuickReplyButton(
        buttonMessage({ templateButtonText: "STOP", templateButtonPayload: "STOP" })
      )
    ).toEqual({ kind: "opt_out", optOutText: "STOP" });
  });

  it("returns null for non-button messages", () => {
    expect(
      resolveTemplateQuickReplyButton({
        messageId: "wamid.text",
        waId: "919876543210",
        timestamp: "1",
        type: "text",
        textBody: "hello",
      })
    ).toBeNull();
  });
});