import { matchLeadAttributionWhatsAppIntro } from "@/lib/lead-attribution/resolve";
import {
  REGISTRATION_BOARD_OPTIONS,
  REGISTRATION_CLASS_OPTIONS,
  REGISTRATION_STREAM_OPTIONS,
  WHATSAPP_GENDER_OPTIONS,
  type WhatsAppGenderOption,
} from "@/lib/server/whatsapp/registration-options";
import {
  REGISTRATION_INTERACTIVE_IDS,
  boardInteractiveId,
  classInteractiveId,
  genderInteractiveId,
  parseBoardInteractiveId,
  parseClassInteractiveId,
  parseGenderInteractiveId,
  parseSeminarInteractiveId,
  parseSeminarPageInteractiveId,
  parseStreamInteractiveId,
  seminarInteractiveId,
  seminarPageInteractiveId,
  streamInteractiveId,
} from "@/lib/server/whatsapp/registration-interactive-ids";
import { formatNumberedSeminarListRow } from "@/lib/server/whatsapp/seminar-list-display";
import {
  ArtworkSeminarMappingError,
  artworkSeminarSelectionErrorActions,
  buildSeminarArtworkSummaryBody,
  parseArtworkSeminarSelectionInput,
  resolveArtworkSeminarSelection,
  selectedArtworkSeminarIdsStillValid,
  seminarFinishAcknowledgementBody,
  WHATSAPP_SEMINAR_FINISH_BUTTON_TITLE,
  WHATSAPP_SEMINAR_FINISH_REMINDER_PROMPT,
  artworkCatalogueRefreshActions,
  canApplyArtworkNumericSelection,
  hasCurrentWhatsAppArtworkCatalogue,
  isArtworkCatalogueAcknowledgementInput,
  isArtworkSeminarNumericSelectionInput,
  markWhatsAppArtworkCatalogueAcknowledged,
  markWhatsAppArtworkCatalogueShown,
  WHATSAPP_ARTWORK_ACKNOWLEDGED_READY_PROMPT,
  WHATSAPP_ARTWORK_ACKNOWLEDGEMENT_PROMPT,
  whatsAppSeminarPickerActions,
  type ArtworkSeminarResolution,
} from "@/lib/server/whatsapp/whatsapp-artwork-seminar-catalog";
import {
  WHATSAPP_LEGACY_SEMINAR_MIGRATION_MESSAGE,
  WHATSAPP_STALE_SEMINAR_RECOVERY_MESSAGE,
  type WhatsAppSeminarDayCatalog,
} from "@/lib/server/whatsapp/whatsapp-seminar-day-catalog";

export const WHATSAPP_CONVERSATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const WHATSAPP_RESUME_INACTIVITY_MS = 30 * 60 * 1000;
export const WHATSAPP_SEMINAR_LIST_ROW_LIMIT = 10;
export const WHATSAPP_SEMINAR_LIST_PAGE_SIZE = 8;
export const WHATSAPP_SEMINAR_SELECTION_MIN = 1;
export const WHATSAPP_SEMINAR_SELECTION_MAX = 3;
export const WHATSAPP_CITY_PROMPT = "And which city are you coming from? 📍";

export const WHATSAPP_WELCOME_BUTTON_TITLE = "Let\u2019s Go \u2192";

export function exportWhatsAppFirstName(studentName: string | null): string {
  const trimmed = studentName?.trim();
  if (!trimmed) {
    return "there";
  }
  return trimmed.split(/\s+/)[0] ?? "there";
}
/** @deprecated Use WHATSAPP_SEMINAR_SELECTION_MAX */
export const WHATSAPP_SEMINAR_SELECTION_TARGET = WHATSAPP_SEMINAR_SELECTION_MAX;

export type WhatsAppConversationStatus =
  | "ACTIVE"
  | "READY_TO_REGISTER"
  | "COMPLETED"
  | "CANCELLED";

export type WhatsAppConversationStep =
  | "AWAITING_START"
  | "AWAITING_NAME"
  | "AWAITING_EMAIL"
  | "AWAITING_CLASS"
  | "AWAITING_GENDER"
  | "AWAITING_BOARD"
  | "AWAITING_STREAM"
  | "AWAITING_COLLEGE"
  | "AWAITING_CITY"
  | "AWAITING_SEMINARS"
  | "AWAITING_SEMINAR_FINISH"
  | "READY_TO_REGISTER"
  | "COMPLETED"
  | "CANCELLED";

export type WhatsAppConversationState = {
  waId: string;
  status: WhatsAppConversationStatus;
  currentStep: WhatsAppConversationStep;
  studentName: string | null;
  email: string | null;
  classLabel: string | null;
  gender: WhatsAppGenderOption | null;
  board: string | null;
  interestedStream: string | null;
  college: string | null;
  city: string | null;
  selectedSeminarIds: string[];
  /** Set when the user has been shown the current WhatsApp seminar artwork catalogue. */
  seminarArtworkCatalogueVersion?: number | null;
  seminarArtworkCatalogueAcknowledged?: boolean | null;
  completedRegistrationId: string | null;
  registrationAttemptId?: string | null;
  attributionTrackingCode?: string | null;
  leadSource?: string | null;
  leadSubSource?: string | null;
};

export type SeminarOption = {
  id: string;
  title: string;
  date?: string;
  startTime?: string;
};

export type WhatsAppBotButton = {
  id: string;
  title: string;
};

export type WhatsAppBotListRow = {
  id: string;
  title: string;
  description?: string;
};

export type WhatsAppBotAction =
  | { type: "TEXT"; body: string }
  | {
      type: "BUTTONS";
      body: string;
      buttons: WhatsAppBotButton[];
    }
  | {
      type: "LIST";
      body: string;
      buttonText: string;
      sections: Array<{ title: string; rows: WhatsAppBotListRow[] }>;
    }
  | {
      type: "MEDIA";
      mimeType: "image/png";
      filename: string;
      contentBase64: string;
      caption?: string;
    }
  | {
      type: "URL_CTA";
      body: string;
      displayText: string;
      url: string;
    }
  | {
      type: "LOCATION";
      latitude: number;
      longitude: number;
      name: string;
      address: string;
      /**
       * registration_follow_up is held until this batch's entry-pass QR is accepted.
       * venue_faq is a standalone pin and does not require a QR.
       * Omitted locations stay on the registration follow-up path.
       */
      locationPurpose?: "registration_follow_up" | "venue_faq";
    };

export type IncomingConversationMessage = {
  text?: string;
  interactiveId?: string;
};

export type ConversationTurnResult = {
  conversation: WhatsAppConversationState;
  actions: WhatsAppBotAction[];
  refreshExpiry: boolean;
  resetReminderTracking?: boolean;
};

export function isIncompleteConversationStatus(
  status: WhatsAppConversationStatus
): boolean {
  return status === "ACTIVE" || status === "READY_TO_REGISTER";
}

export function shouldRefreshIncompleteConversationExpiry(
  status: WhatsAppConversationStatus
): boolean {
  return isIncompleteConversationStatus(status);
}

export function resolveConversationRefreshExpiry(
  conversation: WhatsAppConversationState,
  turnRefreshExpiry: boolean
): boolean {
  if (
    conversation.status === "COMPLETED" ||
    conversation.status === "CANCELLED"
  ) {
    return false;
  }
  if (shouldRefreshIncompleteConversationExpiry(conversation.status)) {
    return true;
  }
  return turnRefreshExpiry;
}

export function computePreviousActivityAtFromExpiresAt(expiresAt: Date): Date {
  return new Date(expiresAt.getTime() - WHATSAPP_CONVERSATION_TTL_MS);
}

export function isReturningUserInactivity(
  previousActivityAt: Date | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!previousActivityAt) {
    return true;
  }
  return nowMs - previousActivityAt.getTime() >= WHATSAPP_RESUME_INACTIVITY_MS;
}

export function normalizeWaId(waId: string): string {
  return waId.replace(/\D/g, "");
}

function preserveEstablishedLeadAttribution(
  from: WhatsAppConversationState,
  to: WhatsAppConversationState
): WhatsAppConversationState {
  if (!from.attributionTrackingCode?.trim()) {
    return to;
  }
  return {
    ...to,
    attributionTrackingCode: from.attributionTrackingCode,
    leadSource: from.leadSource ?? null,
    leadSubSource: from.leadSubSource ?? null,
  };
}

function clearLeadAttributionFields<T extends WhatsAppConversationState>(
  conversation: T
): T {
  return {
    ...conversation,
    attributionTrackingCode: null,
    leadSource: null,
    leadSubSource: null,
  };
}

function conversationWithIntroAttribution(
  conversation: WhatsAppConversationState,
  introAttribution: NonNullable<
    ReturnType<typeof matchLeadAttributionWhatsAppIntro>
  >
): WhatsAppConversationState {
  return {
    ...createInitialConversationState(conversation.waId),
    registrationAttemptId: conversation.registrationAttemptId ?? null,
    attributionTrackingCode: introAttribution.trackingCode,
    leadSource: introAttribution.leadSource,
    leadSubSource: introAttribution.leadSubSource,
  };
}

export function createInitialConversationState(waId: string): WhatsAppConversationState {
  return {
    waId: normalizeWaId(waId),
    status: "ACTIVE",
    currentStep: "AWAITING_START",
    studentName: null,
    email: null,
    classLabel: null,
    gender: null,
    board: null,
    interestedStream: null,
    college: null,
    city: null,
    selectedSeminarIds: [],
    seminarArtworkCatalogueVersion: null,
    seminarArtworkCatalogueAcknowledged: null,
    completedRegistrationId: null,
    registrationAttemptId: null,
    attributionTrackingCode: null,
    leadSource: null,
    leadSubSource: null,
  };
}

export function resetConversationAnswers(
  conversation: WhatsAppConversationState
): WhatsAppConversationState {
  return preserveEstablishedLeadAttribution(conversation, {
    ...createInitialConversationState(conversation.waId),
    status: "ACTIVE",
    currentStep: "AWAITING_NAME",
    completedRegistrationId: null,
    registrationAttemptId: conversation.registrationAttemptId ?? null,
  });
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function isValidName(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 2 && trimmed.length <= 120;
}

function isValidPlaceName(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 2 && trimmed.length <= 200;
}

function isGreetingText(text: string): boolean {
  const normalized = text.trim().toLowerCase();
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

function isCancelText(text: string): boolean {
  return text.trim().toLowerCase() === "cancel";
}

function normalizeDecisionText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ");
}

export function isFinishRegistrationText(text: string): boolean {
  const normalized = normalizeDecisionText(text);
  return (
    normalized === "done" ||
    normalized === "finish" ||
    normalized === "finished" ||
    normalized === "register" ||
    normalized === "proceed" ||
    normalized === "that's all" ||
    normalized === "thats all" ||
    normalized === "no more" ||
    normalized === "enough"
  );
}

export function isChooseAnotherSeminarText(text: string): boolean {
  const normalized = normalizeDecisionText(text);
  return (
    normalized === "more" ||
    normalized === "another" ||
    normalized === "choose another" ||
    normalized === "one more" ||
    normalized === "show more"
  );
}

export function isRestartRegistrationText(text: string): boolean {
  const normalized = normalizeDecisionText(text);
  return (
    normalized === "restart" ||
    normalized === "start over" ||
    normalized === "reset"
  );
}

function isFinishSeminarInteractiveId(interactiveId: string | undefined): boolean {
  return (
    interactiveId === REGISTRATION_INTERACTIVE_IDS.FINISH ||
    interactiveId === REGISTRATION_INTERACTIVE_IDS.FINISH_LEGACY
  );
}

function isChooseAnotherSeminarInteractiveId(
  interactiveId: string | undefined
): boolean {
  return interactiveId === REGISTRATION_INTERACTIVE_IDS.CHOOSE_ANOTHER;
}

function remainingSeminarOptions(
  seminarOptions: SeminarOption[],
  selectedSeminarIds: string[]
): SeminarOption[] {
  return seminarOptions.filter(
    (seminar) => !selectedSeminarIds.includes(seminar.id)
  );
}

function welcomeActions(): WhatsAppBotAction[] {
  return [
    {
      type: "BUTTONS",
      body: `👋 Hey! Welcome to Career Uttsav 2026.

Still figuring out what comes after Class 12?
Already know? Or somewhere in between? 😄
You’re in the right place.

Meet universities, explore careers, attend expert sessions and get answers to your questions — all under one roof.

🎟️ Entry is FREE.
I’ll get your pass ready. Takes about 2 minutes.`,
      buttons: [
        {
          id: REGISTRATION_INTERACTIVE_IDS.START,
          title: WHATSAPP_WELCOME_BUTTON_TITLE,
        },
      ],
    },
  ];
}

function nameStepActions(): WhatsAppBotAction[] {
  return [
    {
      type: "TEXT",
      body: `First things first 👋

What should I call you?

Type your full name as you’d like it on your event pass.`,
    },
  ];
}

function cancelledActions(): WhatsAppBotAction[] {
  return [
    {
      type: "TEXT",
      body: `No problem — I’ve paused your registration.

Whenever you’re ready, send Hi and we’ll pick it up again.`,
    },
  ];
}

function completedCancelBlockedActions(): WhatsAppBotAction[] {
  return [
    {
      type: "TEXT",
      body: `Your registration is already complete. Your Registration ID and QR code have already been generated, so it can't be cancelled from WhatsApp.`,
    },
  ];
}

function beginNameStep(
  conversation: WhatsAppConversationState,
  seminarOptions: SeminarOption[]
): ConversationTurnResult {
  return {
    conversation: {
      ...conversation,
      status: "ACTIVE",
      currentStep: "AWAITING_NAME",
    },
    actions: nameStepActions(),
    refreshExpiry: true,
  };
}

export function buildWelcomeBackPromptActions(
  _conversation: WhatsAppConversationState
): WhatsAppBotAction[] {
  return [
    {
      type: "BUTTONS",
      body: `Welcome back 👋

I’ve saved your Career Uttsav registration progress.

You can continue right where you left off.`,
      buttons: [
        {
          id: REGISTRATION_INTERACTIVE_IDS.CONTINUE,
          title: "Continue",
        },
        {
          id: REGISTRATION_INTERACTIVE_IDS.RESTART,
          title: "Start Over",
        },
      ],
    },
  ];
}

function recentGreetingRepromptResult(
  conversation: WhatsAppConversationState,
  seminarOptions: SeminarOption[],
  eventArtworkSeminarOptions: SeminarOption[],
  seminarDayCatalog: WhatsAppSeminarDayCatalog,
  completedRegistrationNumber?: string | null
): ConversationTurnResult {
  if (isLegacySeminarSelectionState(conversation)) {
    return migrateLegacySeminarFlow(conversation);
  }

  const staleRecovery = recoverIfStaleSeminarSelections(
    conversation,
    eventArtworkSeminarOptions
  );
  if (staleRecovery) {
    return staleRecovery;
  }

  return {
    conversation,
    actions: promptForStep(
      conversation.currentStep,
      seminarOptions,
      conversation,
      completedRegistrationNumber,
      seminarDayCatalog
    ),
    refreshExpiry: true,
  };
}

const CONTROLLED_FIELD_RETRY_MESSAGE =
  "Please choose one of the options below so I can save it correctly.";

function isGreetingOrStartResumeMessage(
  text: string,
  interactiveId: string | undefined
): boolean {
  return (
    (text !== "" && isGreetingText(text)) ||
    interactiveId === REGISTRATION_INTERACTIVE_IDS.START
  );
}

export function resumeProgressContextLine(
  conversation: WhatsAppConversationState
): string {
  if (conversation.status === "READY_TO_REGISTER") {
    const count = conversation.selectedSeminarIds.length;
    if (count === 1) {
      return "Seminars selected: 1";
    }
    if (count === 2) {
      return "Seminars selected: 2";
    }
    if (count >= WHATSAPP_SEMINAR_SELECTION_MAX) {
      return "Seminars selected: 3";
    }
    return "Next step: Complete registration";
  }

  switch (conversation.currentStep) {
    case "AWAITING_NAME":
      return "Next step: Full name";
    case "AWAITING_EMAIL":
      return "Next step: Email";
    case "AWAITING_CLASS":
      return "Next step: Class";
    case "AWAITING_GENDER":
      return "Next step: Gender";
    case "AWAITING_BOARD":
      return "Next step: Board";
    case "AWAITING_STREAM":
      return "Next step: Stream";
    case "AWAITING_COLLEGE":
      return "Next step: College";
    case "AWAITING_CITY":
      return "Next step: City";
    case "AWAITING_SEMINARS":
      return "Next step: Seminar selection";
    case "AWAITING_SEMINAR_FINISH": {
      const count = conversation.selectedSeminarIds.length;
      if (count === 1) {
        return "Seminars selected: 1";
      }
      if (count === 2) {
        return "Seminars selected: 2";
      }
      if (count >= WHATSAPP_SEMINAR_SELECTION_MAX) {
        return "Seminars selected: 3";
      }
      return "Next step: Finish registration";
    }
    default:
      return "Next step: Continue registration";
  }
}

function performRegistrationRestart(
  conversation: WhatsAppConversationState
): ConversationTurnResult {
  if (
    conversation.status === "COMPLETED" &&
    conversation.completedRegistrationId
  ) {
    return {
      conversation,
      actions: completedCancelBlockedActions(),
      refreshExpiry: false,
    };
  }

  const reset = resetConversationAnswers(conversation);
  return {
    conversation: reset,
    actions: [
      {
        type: "TEXT",
        body: `First things first 👋

What should I call you?

Type your full name as you’d like it on your event pass.`,
      },
    ],
    refreshExpiry: true,
    resetReminderTracking: true,
  };
}

export function buildInvalidSeminarRecoveryResult(
  conversation: WhatsAppConversationState
): ConversationTurnResult {
  return {
    conversation: markWhatsAppArtworkCatalogueShown({
      ...conversation,
      status: "ACTIVE",
      currentStep: "AWAITING_SEMINARS",
      selectedSeminarIds: [],
      seminarArtworkCatalogueAcknowledged: false,
    }),
    actions: [
      { type: "TEXT", body: WHATSAPP_STALE_SEMINAR_RECOVERY_MESSAGE },
      ...whatsAppSeminarPickerActions(),
    ],
    refreshExpiry: true,
  };
}

function recoverIfStaleSeminarSelections(
  conversation: WhatsAppConversationState,
  eventArtworkSeminarOptions: SeminarOption[]
): ConversationTurnResult | null {
  if (
    conversation.currentStep !== "AWAITING_SEMINAR_FINISH" &&
    conversation.currentStep !== "READY_TO_REGISTER"
  ) {
    return null;
  }

  if (conversation.selectedSeminarIds.length === 0) {
    return null;
  }

  if (
    !canApplyArtworkNumericSelection(conversation) &&
    conversation.selectedSeminarIds.length > 0
  ) {
    return buildInvalidSeminarRecoveryResult(conversation);
  }

  const resolution = resolveArtworkSeminarSelection(eventArtworkSeminarOptions);
  if (
    selectedArtworkSeminarIdsStillValid(
      conversation.selectedSeminarIds,
      resolution
    )
  ) {
    return null;
  }

  return buildInvalidSeminarRecoveryResult(conversation);
}

export function expiredSessionNoticeAction(): WhatsAppBotAction {
  return {
    type: "TEXT",
    body: `Looks like your earlier session has expired.

No worries — let’s get your Career Uttsav pass started again.`,
  };
}

function classListActions(): WhatsAppBotAction[] {
  return [
    {
      type: "LIST",
      body: "Now tell me a little about you.\n\nWhich class are you currently studying in? 👇",
      buttonText: "Select Class",
      sections: [
        {
          title: "Class",
          rows: REGISTRATION_CLASS_OPTIONS.map((classLabel) => ({
            id: classInteractiveId(classLabel),
            title: classLabel,
          })),
        },
      ],
    },
  ];
}

function genderButtonActions(): WhatsAppBotAction[] {
  return [
    {
      type: "BUTTONS",
      body: "Please select your gender.",
      buttons: WHATSAPP_GENDER_OPTIONS.map((gender) => ({
        id: genderInteractiveId(gender),
        title: gender,
      })),
    },
  ];
}

function boardListActions(): WhatsAppBotAction[] {
  return [
    {
      type: "LIST",
      body: "Which board are you studying under?",
      buttonText: "Select Board",
      sections: [
        {
          title: "Board",
          rows: REGISTRATION_BOARD_OPTIONS.map((board) => ({
            id: boardInteractiveId(board),
            title: board,
          })),
        },
      ],
    },
  ];
}

function streamButtonActions(): WhatsAppBotAction[] {
  return [
    {
      type: "BUTTONS",
      body: "And what stream are you interested in?",
      buttons: REGISTRATION_STREAM_OPTIONS.map((stream) => ({
        id: streamInteractiveId(stream),
        title: stream,
      })),
    },
  ];
}

export function seminarListPageForSeminar(
  seminarOptions: SeminarOption[],
  seminarId: string
): number {
  if (seminarOptions.length <= WHATSAPP_SEMINAR_LIST_ROW_LIMIT) {
    return 0;
  }

  const index = seminarOptions.findIndex((seminar) => seminar.id === seminarId);
  if (index < 0) {
    return 0;
  }

  return Math.floor(index / WHATSAPP_SEMINAR_LIST_PAGE_SIZE);
}

function toSeminarListRow(
  seminar: SeminarOption,
  globalIndex: number,
  selectedSeminarIds: string[]
): WhatsAppBotListRow {
  const { title, description } = formatNumberedSeminarListRow({
    displayNumber: globalIndex + 1,
    fullTitle: seminar.title,
    selected: selectedSeminarIds.includes(seminar.id),
  });

  return {
    id: seminarInteractiveId(seminar.id),
    title,
    description,
  };
}

export function buildSeminarListRows(
  seminarOptions: SeminarOption[],
  selectedSeminarIds: string[],
  listPage = 0
): WhatsAppBotListRow[] {
  if (seminarOptions.length <= WHATSAPP_SEMINAR_LIST_ROW_LIMIT) {
    return seminarOptions.map((seminar, index) =>
      toSeminarListRow(seminar, index, selectedSeminarIds)
    );
  }

  const totalPages = Math.ceil(
    seminarOptions.length / WHATSAPP_SEMINAR_LIST_PAGE_SIZE
  );
  const safePage = Math.min(Math.max(listPage, 0), totalPages - 1);
  const start = safePage * WHATSAPP_SEMINAR_LIST_PAGE_SIZE;
  const pageSeminars = seminarOptions.slice(
    start,
    start + WHATSAPP_SEMINAR_LIST_PAGE_SIZE
  );

  const rows: WhatsAppBotListRow[] = pageSeminars.map((seminar, pageIndex) =>
    toSeminarListRow(seminar, start + pageIndex, selectedSeminarIds)
  );

  if (safePage > 0) {
    rows.push({
      id: seminarPageInteractiveId(safePage - 1),
      title: "← Previous",
    });
  }
  if (safePage < totalPages - 1) {
    rows.push({
      id: seminarPageInteractiveId(safePage + 1),
      title: "More seminars →",
    });
  }

  return rows.slice(0, WHATSAPP_SEMINAR_LIST_ROW_LIMIT);
}

function seminarTitleForOption(
  seminarOptions: SeminarOption[],
  seminarId: string
): string {
  return seminarOptions.find((seminar) => seminar.id === seminarId)?.title ?? "";
}

function seminarTitlesForIds(
  seminarOptions: SeminarOption[],
  selectedSeminarIds: string[]
): string[] {
  return selectedSeminarIds.map((seminarId) =>
    seminarTitleForOption(seminarOptions, seminarId)
  );
}

function seminarFinishButtonActions(body: string): WhatsAppBotAction[] {
  return [
    {
      type: "BUTTONS",
      body,
      buttons: [
        {
          id: REGISTRATION_INTERACTIVE_IDS.FINISH,
          title: WHATSAPP_SEMINAR_FINISH_BUTTON_TITLE,
        },
      ],
    },
  ];
}

function seminarFinishReminderButtonActions(): WhatsAppBotAction[] {
  return seminarFinishButtonActions(WHATSAPP_SEMINAR_FINISH_REMINDER_PROMPT);
}

function isLegacySeminarSelectionState(
  conversation: WhatsAppConversationState
): boolean {
  return (
    conversation.currentStep === "AWAITING_SEMINARS" &&
    conversation.selectedSeminarIds.length > 0
  );
}

function migrateLegacySeminarFlow(
  conversation: WhatsAppConversationState
): ConversationTurnResult {
  return {
    conversation: markWhatsAppArtworkCatalogueShown({
      ...conversation,
      status: "ACTIVE",
      currentStep: "AWAITING_SEMINARS",
      selectedSeminarIds: [],
      seminarArtworkCatalogueAcknowledged: false,
    }),
    actions: [
      {
        type: "TEXT",
        body: WHATSAPP_LEGACY_SEMINAR_MIGRATION_MESSAGE,
      },
      ...whatsAppSeminarPickerActions(),
    ],
    refreshExpiry: true,
  };
}

function transitionToSeminarFinish(
  conversation: WhatsAppConversationState,
  seminarIds: string[]
): ConversationTurnResult {
  return {
    conversation: {
      ...conversation,
      status: "ACTIVE",
      currentStep: "AWAITING_SEMINAR_FINISH",
      selectedSeminarIds: seminarIds,
    },
    actions: seminarFinishButtonActions(
      seminarFinishAcknowledgementBody(seminarIds.length)
    ),
    refreshExpiry: true,
  };
}

function transitionToReadyToRegisterAfterFinish(
  conversation: WhatsAppConversationState,
  eventArtworkSeminarOptions: SeminarOption[]
): ConversationTurnResult {
  const resolution = resolveArtworkSeminarSelection(eventArtworkSeminarOptions);
  return {
    conversation: {
      ...conversation,
      status: "READY_TO_REGISTER",
      currentStep: "READY_TO_REGISTER",
    },
    actions: [
      {
        type: "TEXT",
        body: buildSeminarArtworkSummaryBody(
          conversation.selectedSeminarIds,
          resolution
        ),
      },
    ],
    refreshExpiry: true,
  };
}

function alreadyRegisteredActions(
  registrationNumber?: string | null
): WhatsAppBotAction[] {
  const actions: WhatsAppBotAction[] = [
    {
      type: "TEXT",
      body: "You're already registered for Career Uttsav.",
    },
  ];
  if (registrationNumber) {
    actions.push({
      type: "TEXT",
      body: `Registration Number:\n${registrationNumber}`,
    });
  }
  return actions;
}

export function promptForStep(
  step: WhatsAppConversationStep,
  seminarOptions: SeminarOption[],
  conversation: WhatsAppConversationState,
  completedRegistrationNumber?: string | null,
  seminarDayCatalog?: WhatsAppSeminarDayCatalog
): WhatsAppBotAction[] {
  switch (step) {
    case "AWAITING_START":
      return welcomeActions();
    case "AWAITING_NAME":
      return nameStepActions();
    case "AWAITING_EMAIL":
      return [
        {
          type: "TEXT",
          body: `What’s your email ID?

I’ll send your registration confirmation and important event updates there too.`,
        },
      ];
    case "AWAITING_CLASS":
      return classListActions();
    case "AWAITING_GENDER":
      return genderButtonActions();
    case "AWAITING_BOARD":
      return boardListActions();
    case "AWAITING_STREAM":
      return streamButtonActions();
    case "AWAITING_COLLEGE":
      return [
        {
          type: "TEXT",
          body: `Almost getting to the fun part 😄

What’s the name of your school / PU college?`,
        },
      ];
    case "AWAITING_CITY":
      return [{ type: "TEXT", body: WHATSAPP_CITY_PROMPT }];
    case "AWAITING_SEMINARS":
      return whatsAppSeminarPickerActions();
    case "AWAITING_SEMINAR_FINISH":
      return seminarFinishReminderButtonActions();
    case "READY_TO_REGISTER":
      return [];
    case "COMPLETED":
      return alreadyRegisteredActions(completedRegistrationNumber);
    case "CANCELLED":
      return cancelledActions();
    default:
      return [];
  }
}

function withStep(
  conversation: WhatsAppConversationState,
  step: WhatsAppConversationStep,
  seminarOptions: SeminarOption[],
  refreshExpiry = true,
  completedRegistrationNumber?: string | null,
  seminarDayCatalog?: WhatsAppSeminarDayCatalog
): ConversationTurnResult {
  const next: WhatsAppConversationState = {
    ...conversation,
    currentStep: step,
    status:
      step === "READY_TO_REGISTER"
        ? "READY_TO_REGISTER"
        : step === "COMPLETED"
          ? "COMPLETED"
          : step === "CANCELLED"
            ? "CANCELLED"
            : "ACTIVE",
  };
  return {
    conversation: next,
    actions: promptForStep(
      step,
      seminarOptions,
      next,
      completedRegistrationNumber,
      seminarDayCatalog
    ),
    refreshExpiry,
  };
}

function handleGlobalControls(
  conversation: WhatsAppConversationState,
  message: IncomingConversationMessage,
  seminarOptions: SeminarOption[],
  eventArtworkSeminarOptions: SeminarOption[],
  seminarDayCatalog: WhatsAppSeminarDayCatalog,
  completedRegistrationNumber?: string | null,
  previousActivityAt?: Date | null
): ConversationTurnResult | null {
  const text = message.text?.trim() ?? "";
  const interactiveId = message.interactiveId;

  if (
    interactiveId === REGISTRATION_INTERACTIVE_IDS.CANCEL ||
    (text && isCancelText(text))
  ) {
    if (
      conversation.status === "COMPLETED" &&
      conversation.completedRegistrationId
    ) {
      return {
        conversation,
        actions: completedCancelBlockedActions(),
        refreshExpiry: false,
      };
    }

    return {
      conversation: clearLeadAttributionFields({
        ...conversation,
        status: "CANCELLED",
        currentStep: "CANCELLED",
      }),
      actions: cancelledActions(),
      refreshExpiry: true,
    };
  }

  if (interactiveId === REGISTRATION_INTERACTIVE_IDS.RESTART) {
    if (conversation.status === "COMPLETED") {
      return {
        conversation,
        actions: promptForStep(
          conversation.currentStep,
          seminarOptions,
          conversation,
          completedRegistrationNumber
        ),
        refreshExpiry: false,
      };
    }
    return performRegistrationRestart(conversation);
  }

  if (text && isRestartRegistrationText(text)) {
    return performRegistrationRestart(conversation);
  }

  if (interactiveId === REGISTRATION_INTERACTIVE_IDS.CONTINUE) {
    if (isLegacySeminarSelectionState(conversation)) {
      return migrateLegacySeminarFlow(conversation);
    }

    const staleRecovery = recoverIfStaleSeminarSelections(
      conversation,
      eventArtworkSeminarOptions
    );
    if (staleRecovery) {
      return staleRecovery;
    }

    return {
      conversation,
      actions: promptForStep(
        conversation.currentStep,
        seminarOptions,
        conversation,
        completedRegistrationNumber,
        seminarDayCatalog
      ),
      refreshExpiry: true,
    };
  }

  if (conversation.status === "CANCELLED") {
    if (interactiveId === REGISTRATION_INTERACTIVE_IDS.START) {
      const reset = {
        ...createInitialConversationState(conversation.waId),
        registrationAttemptId: conversation.registrationAttemptId ?? null,
      };
      return beginNameStep(reset, seminarOptions);
    }
    if (text) {
      const introAttribution = matchLeadAttributionWhatsAppIntro(text);
      if (introAttribution) {
        const attributed = conversationWithIntroAttribution(
          conversation,
          introAttribution
        );
        return {
          conversation: attributed,
          actions: welcomeActions(),
          refreshExpiry: true,
        };
      }
    }
    if (text && isGreetingText(text)) {
      const reset = preserveEstablishedLeadAttribution(conversation, {
        ...createInitialConversationState(conversation.waId),
        registrationAttemptId: conversation.registrationAttemptId ?? null,
      });
      return {
        conversation: reset,
        actions: welcomeActions(),
        refreshExpiry: true,
      };
    }
    return {
      conversation,
      actions: welcomeActions(),
      refreshExpiry: false,
    };
  }

  if (
    conversation.status === "ACTIVE" &&
    conversation.currentStep !== "AWAITING_START" &&
    isGreetingOrStartResumeMessage(text, interactiveId)
  ) {
    const staleRecovery = recoverIfStaleSeminarSelections(
      conversation,
      eventArtworkSeminarOptions
    );
    if (staleRecovery) {
      return staleRecovery;
    }

    if (conversation.currentStep === "AWAITING_SEMINAR_FINISH") {
      return {
        conversation,
        actions: seminarFinishReminderButtonActions(),
        refreshExpiry: true,
      };
    }

    if (isReturningUserInactivity(previousActivityAt)) {
      return {
        conversation,
        actions: buildWelcomeBackPromptActions(conversation),
        refreshExpiry: true,
      };
    }
    return recentGreetingRepromptResult(
      conversation,
      seminarOptions,
      eventArtworkSeminarOptions,
      seminarDayCatalog,
      completedRegistrationNumber
    );
  }

  if (
    conversation.status === "READY_TO_REGISTER" ||
    conversation.status === "COMPLETED"
  ) {
    if (conversation.status === "READY_TO_REGISTER") {
      const staleRecovery = recoverIfStaleSeminarSelections(
        conversation,
        eventArtworkSeminarOptions
      );
      if (staleRecovery) {
        return staleRecovery;
      }
    }

    if (
      conversation.status === "COMPLETED" &&
      isGreetingOrStartResumeMessage(text, interactiveId)
    ) {
      return {
        conversation,
        actions: alreadyRegisteredActions(completedRegistrationNumber),
        refreshExpiry: false,
      };
    }

    if (
      conversation.status === "READY_TO_REGISTER" &&
      isGreetingOrStartResumeMessage(text, interactiveId) &&
      isReturningUserInactivity(previousActivityAt)
    ) {
      return {
        conversation,
        actions: buildWelcomeBackPromptActions(conversation),
        refreshExpiry: true,
      };
    }

    return {
      conversation,
      actions: promptForStep(
        conversation.currentStep,
        seminarOptions,
        conversation,
        completedRegistrationNumber,
        seminarDayCatalog
      ),
      refreshExpiry: true,
    };
  }

  return null;
}

export function processRegistrationConversationTurn(input: {
  conversation: WhatsAppConversationState | null;
  message: IncomingConversationMessage;
  seminarOptions: SeminarOption[];
  eventArtworkSeminarOptions: SeminarOption[];
  seminarDayCatalog: WhatsAppSeminarDayCatalog;
  waId: string;
  completedRegistrationNumber?: string | null;
  sessionExpired?: boolean;
  previousActivityAt?: Date | null;
}): ConversationTurnResult {
  const normalizedWaId = normalizeWaId(input.waId);
  const sessionExpired = input.sessionExpired ?? false;
  let conversation =
    input.conversation ?? createInitialConversationState(normalizedWaId);

  if (conversation.waId !== normalizedWaId) {
    conversation = { ...conversation, waId: normalizedWaId };
  }

  const text = input.message.text?.trim();
  const interactiveId = input.message.interactiveId;

  const global = handleGlobalControls(
    conversation,
    input.message,
    input.seminarOptions,
    input.eventArtworkSeminarOptions,
    input.seminarDayCatalog,
    input.completedRegistrationNumber,
    input.previousActivityAt
  );
  if (global) {
    return global;
  }

  if (conversation.currentStep === "AWAITING_START") {
    if (interactiveId === REGISTRATION_INTERACTIVE_IDS.START) {
      return beginNameStep(conversation, input.seminarOptions);
    }
  if (text) {
    const introAttribution = matchLeadAttributionWhatsAppIntro(text);
    if (introAttribution) {
      if (conversation.attributionTrackingCode?.trim()) {
        const actions = welcomeActions();
        if (sessionExpired) {
          actions.unshift(expiredSessionNoticeAction());
        }
        return {
          conversation,
          actions,
          refreshExpiry: true,
        };
      }
      const attributed = conversationWithIntroAttribution(
        conversation,
        introAttribution
      );
      const actions = welcomeActions();
      if (sessionExpired) {
        actions.unshift(expiredSessionNoticeAction());
      }
      return {
        conversation: attributed,
        actions,
        refreshExpiry: true,
      };
    }
  }
    if (text && isGreetingText(text)) {
      const reset = preserveEstablishedLeadAttribution(conversation, {
        ...createInitialConversationState(conversation.waId),
        registrationAttemptId: conversation.registrationAttemptId ?? null,
      });
      const actions = welcomeActions();
      if (sessionExpired) {
        actions.unshift(expiredSessionNoticeAction());
      }
      return {
        conversation: reset,
        actions,
        refreshExpiry: true,
      };
    }
    const actions = welcomeActions();
    if (sessionExpired) {
      actions.unshift(expiredSessionNoticeAction());
    }
    return {
      conversation,
      actions,
      refreshExpiry: true,
    };
  }

  if (conversation.currentStep === "AWAITING_NAME") {
    if (!text || !isValidName(text)) {
      return {
        conversation,
        actions: [
          {
            type: "TEXT",
            body: "That name doesn’t look complete. Please enter your full name as you’d like it on your event pass.",
          },
        ],
        refreshExpiry: false,
      };
    }
    const studentName = text.trim();
    return {
      conversation: {
        ...conversation,
        studentName,
        currentStep: "AWAITING_EMAIL",
        status: "ACTIVE",
      },
      actions: [
        {
          type: "TEXT",
          body: `Nice to meet you, ${exportWhatsAppFirstName(studentName)}! 🙌`,
        },
        ...promptForStep("AWAITING_EMAIL", input.seminarOptions, {
          ...conversation,
          studentName,
        }),
      ],
      refreshExpiry: true,
    };
  }

  if (conversation.currentStep === "AWAITING_EMAIL") {
    if (!text || !isValidEmail(text)) {
      return {
        conversation,
        actions: [
          {
            type: "TEXT",
            body: "That email doesn’t look quite right. Please check it once and enter a valid email ID.",
          },
        ],
        refreshExpiry: false,
      };
    }
    const email = text.trim().toLowerCase();
    return {
      conversation: {
        ...conversation,
        email,
        currentStep: "AWAITING_CLASS",
        status: "ACTIVE",
      },
      actions: [
        { type: "TEXT", body: "Got it ✓" },
        ...promptForStep("AWAITING_CLASS", input.seminarOptions, {
          ...conversation,
          email,
        }),
      ],
      refreshExpiry: true,
    };
  }

  if (conversation.currentStep === "AWAITING_CLASS") {
    const classLabel = interactiveId
      ? parseClassInteractiveId(interactiveId)
      : null;
    if (!classLabel) {
      return {
        conversation,
        actions: [
          { type: "TEXT", body: CONTROLLED_FIELD_RETRY_MESSAGE },
          ...classListActions(),
        ],
        refreshExpiry: false,
      };
    }
    return {
      conversation: {
        ...conversation,
        classLabel,
        currentStep: "AWAITING_GENDER",
        status: "ACTIVE",
      },
      actions: [
        {
          type: "TEXT",
          body: `Ah, big decision time 😄
Let’s make Career Uttsav useful for you.`,
        },
        ...promptForStep("AWAITING_GENDER", input.seminarOptions, {
          ...conversation,
          classLabel,
        }),
      ],
      refreshExpiry: true,
    };
  }

  if (conversation.currentStep === "AWAITING_GENDER") {
    const gender = interactiveId ? parseGenderInteractiveId(interactiveId) : null;
    if (!gender) {
      return {
        conversation,
        actions: [
          { type: "TEXT", body: CONTROLLED_FIELD_RETRY_MESSAGE },
          ...genderButtonActions(),
        ],
        refreshExpiry: false,
      };
    }
    return withStep(
      { ...conversation, gender },
      "AWAITING_BOARD",
      input.seminarOptions
    );
  }

  if (conversation.currentStep === "AWAITING_BOARD") {
    const board = interactiveId ? parseBoardInteractiveId(interactiveId) : null;
    if (!board) {
      return {
        conversation,
        actions: [
          { type: "TEXT", body: CONTROLLED_FIELD_RETRY_MESSAGE },
          ...boardListActions(),
        ],
        refreshExpiry: false,
      };
    }
    return withStep(
      { ...conversation, board },
      "AWAITING_STREAM",
      input.seminarOptions
    );
  }

  if (conversation.currentStep === "AWAITING_STREAM") {
    const stream = interactiveId ? parseStreamInteractiveId(interactiveId) : null;
    if (!stream) {
      return {
        conversation,
        actions: [
          { type: "TEXT", body: CONTROLLED_FIELD_RETRY_MESSAGE },
          ...streamButtonActions(),
        ],
        refreshExpiry: false,
      };
    }
    return withStep(
      { ...conversation, interestedStream: stream },
      "AWAITING_COLLEGE",
      input.seminarOptions
    );
  }

  if (conversation.currentStep === "AWAITING_COLLEGE") {
    if (!text || !isValidPlaceName(text)) {
      return {
        conversation,
        actions: [
          {
            type: "TEXT",
            body: `Almost getting to the fun part 😄

What’s the name of your school / PU college?`,
          },
        ],
        refreshExpiry: false,
      };
    }
    return withStep(
      { ...conversation, college: text.trim() },
      "AWAITING_CITY",
      input.seminarOptions
    );
  }

  if (conversation.currentStep === "AWAITING_CITY") {
    if (!text || !isValidPlaceName(text)) {
      return {
        conversation,
        actions: [{ type: "TEXT", body: WHATSAPP_CITY_PROMPT }],
        refreshExpiry: false,
      };
    }
    return {
      conversation: markWhatsAppArtworkCatalogueAcknowledged(
        markWhatsAppArtworkCatalogueShown({
          ...conversation,
          city: text.trim(),
          status: "ACTIVE",
          currentStep: "AWAITING_SEMINARS",
        })
      ),
      actions: [
        { type: "TEXT", body: "Perfect 👍" },
        ...whatsAppSeminarPickerActions(),
      ],
      refreshExpiry: true,
    };
  }

  if (conversation.currentStep === "AWAITING_SEMINARS") {
    if (isLegacySeminarSelectionState(conversation)) {
      return migrateLegacySeminarFlow(conversation);
    }

    let resolution: ArtworkSeminarResolution;
    try {
      resolution = resolveArtworkSeminarSelection(
        input.eventArtworkSeminarOptions
      );
    } catch (error) {
      if (error instanceof ArtworkSeminarMappingError) {
        console.error("[whatsapp-registration] artwork seminar mapping failed", {
          unmatchedCount: error.unmatched.length,
          currentStep: conversation.currentStep,
        });
        return buildInvalidSeminarRecoveryResult(conversation);
      }
      throw error;
    }

    if (interactiveId && !text) {
      return {
        conversation,
        actions: artworkSeminarSelectionErrorActions("MALFORMED"),
        refreshExpiry: false,
      };
    }

    if (!text) {
      return {
        conversation,
        actions: whatsAppSeminarPickerActions(),
        refreshExpiry: false,
      };
    }

    if (
      isArtworkCatalogueAcknowledgementInput(text) &&
      hasCurrentWhatsAppArtworkCatalogue(conversation.seminarArtworkCatalogueVersion)
    ) {
      return {
        conversation: markWhatsAppArtworkCatalogueAcknowledged(conversation),
        actions: [
          {
            type: "TEXT",
            body: WHATSAPP_ARTWORK_ACKNOWLEDGED_READY_PROMPT,
          },
        ],
        refreshExpiry: true,
      };
    }

    if (
      isArtworkSeminarNumericSelectionInput(text) &&
      !canApplyArtworkNumericSelection(conversation)
    ) {
      return {
        conversation: {
          ...markWhatsAppArtworkCatalogueShown(conversation),
          seminarArtworkCatalogueAcknowledged: false,
        },
        actions: [
          ...artworkCatalogueRefreshActions(text),
          { type: "TEXT", body: WHATSAPP_ARTWORK_ACKNOWLEDGEMENT_PROMPT },
        ],
        refreshExpiry: true,
      };
    }

    const parsed = parseArtworkSeminarSelectionInput(text, resolution);
    if (!parsed.ok) {
      return {
        conversation,
        actions: artworkSeminarSelectionErrorActions(parsed.error),
        refreshExpiry: false,
      };
    }

    return transitionToSeminarFinish(conversation, parsed.seminarIds);
  }

  if (conversation.currentStep === "AWAITING_SEMINAR_FINISH") {
    const staleRecovery = recoverIfStaleSeminarSelections(
      conversation,
      input.eventArtworkSeminarOptions
    );
    if (staleRecovery) {
      return staleRecovery;
    }

    if (
      isFinishSeminarInteractiveId(interactiveId) ||
      (text && isFinishRegistrationText(text))
    ) {
      return transitionToReadyToRegisterAfterFinish(
        conversation,
        input.eventArtworkSeminarOptions
      );
    }

    return {
      conversation,
      actions: seminarFinishReminderButtonActions(),
      refreshExpiry: false,
    };
  }

  return {
    conversation,
    actions: promptForStep(
      conversation.currentStep,
      input.seminarOptions,
      conversation,
      input.completedRegistrationNumber,
      input.seminarDayCatalog
    ),
    refreshExpiry: false,
  };
}

export function isSupportedConversationMessageType(type: string): boolean {
  return type === "text" || type === "interactive" || type === "button";
}
