import type {
  WhatsAppConversationState,
  WhatsAppConversationStatus,
  WhatsAppConversationStep,
} from "@/lib/server/whatsapp/registration-conversation";
import type {
  WhatsAppConversationStatus as PrismaWhatsAppConversationStatus,
  WhatsAppConversationStep as PrismaWhatsAppConversationStep,
  Gender,
  Prisma,
} from "@/lib/generated/prisma/client";
import type { WhatsAppRegistrationConversation } from "@/lib/generated/prisma/client";

export function parseSelectedSeminarPayload(value: unknown): {
  selectedSeminarIds: string[];
  seminarArtworkCatalogueVersion: number | null;
  seminarArtworkCatalogueAcknowledged: boolean;
} {
  if (Array.isArray(value)) {
    return {
      selectedSeminarIds: value.filter(
        (item): item is string => typeof item === "string"
      ),
      seminarArtworkCatalogueVersion: null,
      seminarArtworkCatalogueAcknowledged: false,
    };
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const selectedSeminarIds = Array.isArray(record.seminarIds)
      ? record.seminarIds.filter(
          (item): item is string => typeof item === "string"
        )
      : [];
    const seminarArtworkCatalogueVersion =
      typeof record.artworkCatalogueVersion === "number"
        ? record.artworkCatalogueVersion
        : null;
    const seminarArtworkCatalogueAcknowledged =
      record.artworkCatalogueAcknowledged === true;
    return {
      selectedSeminarIds,
      seminarArtworkCatalogueVersion,
      seminarArtworkCatalogueAcknowledged,
    };
  }

  return {
    selectedSeminarIds: [],
    seminarArtworkCatalogueVersion: null,
    seminarArtworkCatalogueAcknowledged: false,
  };
}

export function serializeSelectedSeminarPayload(state: {
  selectedSeminarIds: string[];
  seminarArtworkCatalogueVersion?: number | null;
  seminarArtworkCatalogueAcknowledged?: boolean | null;
}): Prisma.InputJsonValue {
  if (
    state.seminarArtworkCatalogueVersion != null ||
    state.seminarArtworkCatalogueAcknowledged === true
  ) {
    return {
      seminarIds: state.selectedSeminarIds,
      artworkCatalogueVersion: state.seminarArtworkCatalogueVersion ?? null,
      artworkCatalogueAcknowledged:
        state.seminarArtworkCatalogueAcknowledged === true,
    };
  }
  return state.selectedSeminarIds;
}

export function mapPrismaConversationToState(
  record: WhatsAppRegistrationConversation
): WhatsAppConversationState {
  return {
    waId: record.waId,
    status: record.status as WhatsAppConversationStatus,
    currentStep: record.currentStep as WhatsAppConversationStep,
    studentName: record.studentName,
    email: record.email,
    classLabel: record.classLabel,
    gender:
      record.gender === "Male" || record.gender === "Female"
        ? record.gender
        : null,
    board: record.board,
    interestedStream: record.interestedStream,
    college: record.college,
    city: record.city,
    ...parseSelectedSeminarPayload(record.selectedSeminarIds),
    completedRegistrationId: record.completedRegistrationId,
    registrationAttemptId: record.registrationAttemptId ?? null,
    attributionTrackingCode: record.attributionTrackingCode ?? null,
    leadSource: record.leadSource ?? null,
    leadSubSource: record.leadSubSource ?? null,
  };
}

export function mapStateToPrismaConversationData(
  state: WhatsAppConversationState,
  expiresAt: Date
) {
  return {
    waId: state.waId,
    status: state.status as PrismaWhatsAppConversationStatus,
    currentStep: state.currentStep as PrismaWhatsAppConversationStep,
    studentName: state.studentName,
    email: state.email,
    classLabel: state.classLabel,
    gender: state.gender as Gender | null,
    board: state.board,
    interestedStream: state.interestedStream,
    college: state.college,
    city: state.city,
    selectedSeminarIds: serializeSelectedSeminarPayload(state),
    completedRegistrationId: state.completedRegistrationId ?? null,
    registrationAttemptId: state.registrationAttemptId ?? null,
    attributionTrackingCode: state.attributionTrackingCode ?? null,
    leadSource: state.leadSource ?? null,
    leadSubSource: state.leadSubSource ?? null,
    expiresAt,
  };
}
