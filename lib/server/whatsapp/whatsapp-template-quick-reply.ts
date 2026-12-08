import { isWhatsAppOptOutMessage } from "@/lib/server/whatsapp/campaign-suppression";
import type { NormalizedWhatsAppMessage } from "@/lib/server/whatsapp/meta-webhook";

export type TemplateQuickReplyResolution =
  | { kind: "registration"; registrationText: string }
  | { kind: "opt_out"; optOutText: string }
  | { kind: "unknown" };

/** Visible label on Meta template quick-reply buttons for event registration. */
export const WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT = "Register Now";

const DEFAULT_REGISTRATION_QUICK_REPLY_PAYLOADS = [
  WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT,
  "register_now",
  "REGISTER_NOW",
  "register now",
] as const;

function normalizeQuickReplyToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ");
}

function configuredRegistrationPayloads(): Set<string> {
  const fromEnv = process.env.WHATSAPP_TEMPLATE_REGISTRATION_QUICK_REPLY_PAYLOADS?.trim();
  const extra = fromEnv
    ? fromEnv.split(",").map((part) => part.trim()).filter(Boolean)
    : [];
  const keys = new Set<string>();
  for (const payload of [...DEFAULT_REGISTRATION_QUICK_REPLY_PAYLOADS, ...extra]) {
    keys.add(normalizeQuickReplyToken(payload));
  }
  return keys;
}

export function isRegistrationEntryText(text: string | undefined): boolean {
  if (!text?.trim()) {
    return false;
  }
  const normalized = normalizeQuickReplyToken(text);
  if (normalized === "register now") {
    return true;
  }
  return (
    normalized === "hi" ||
    normalized === "hello" ||
    normalized === "hey" ||
    normalized === "register" ||
    normalized === "start" ||
    normalized === "hii" ||
    normalized === "namaste"
  );
}

export function isTemplateRegistrationQuickReply(input: {
  buttonText?: string;
  buttonPayload?: string;
}): boolean {
  const payloads = configuredRegistrationPayloads();
  const candidates = [input.buttonPayload, input.buttonText].filter(
    (value): value is string => Boolean(value?.trim())
  );
  for (const candidate of candidates) {
    if (payloads.has(normalizeQuickReplyToken(candidate))) {
      return true;
    }
  }
  return candidates.some((candidate) => isRegistrationEntryText(candidate));
}

export function registrationTextFromTemplateQuickReply(input: {
  buttonText?: string;
  buttonPayload?: string;
}): string {
  const visible = input.buttonText?.trim();
  if (visible && normalizeQuickReplyToken(visible) === "register now") {
    return WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT;
  }
  if (visible && isRegistrationEntryText(visible)) {
    return visible;
  }
  return WHATSAPP_TEMPLATE_REGISTER_NOW_BUTTON_TEXT;
}

export function resolveTemplateQuickReplyButton(
  message: NormalizedWhatsAppMessage
): TemplateQuickReplyResolution | null {
  if (message.type !== "button") {
    return null;
  }

  const buttonText = message.templateButtonText?.trim();
  const buttonPayload = message.templateButtonPayload?.trim();

  if (!buttonText && !buttonPayload) {
    return { kind: "unknown" };
  }

  const optOutCandidate = buttonText ?? buttonPayload ?? "";
  if (isWhatsAppOptOutMessage(optOutCandidate)) {
    return { kind: "opt_out", optOutText: optOutCandidate };
  }

  if (isTemplateRegistrationQuickReply({ buttonText, buttonPayload })) {
    return {
      kind: "registration",
      registrationText: registrationTextFromTemplateQuickReply({
        buttonText,
        buttonPayload,
      }),
    };
  }

  return { kind: "unknown" };
}