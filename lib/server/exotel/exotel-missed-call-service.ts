import { Prisma } from "@/lib/generated/prisma/client";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { TELEPHONY_MISSED_CALL_ATTEMPT_STEP } from "@/lib/registration-attempt";
import { prisma } from "@/lib/server/prisma";
import { isPrismaRegistrationPersistence } from "@/lib/server/registration-persistence-mode";
import type { ParsedExotelPassthruQuery } from "@/lib/server/exotel/exotel-passthru";
import { maskPhoneLast10, logExotelMissedCall } from "@/lib/server/exotel/exotel-log";
import { generateId } from "@/lib/utils";

export type ExotelMissedCallProcessOutcome =
  | "duplicate_callback"
  | "lead_created"
  | "lead_reused"
  | "lead_preserved_other_source"
  | "student_already_registered";

type ProcessInput = ParsedExotelPassthruQuery & {
  eventId?: string;
};

async function hasCompletedStudent(
  tx: Prisma.TransactionClient,
  eventId: string,
  phoneLast10: string
): Promise<boolean> {
  const row = await tx.registration.findFirst({
    where: {
      kind: "student",
      eventId,
      phoneLast10,
    },
    select: { id: true },
  });
  return Boolean(row);
}

async function findInProgressNonTelephony(
  tx: Prisma.TransactionClient,
  eventId: string,
  phoneLast10: string
) {
  return tx.registrationAttempt.findFirst({
    where: {
      eventId,
      phoneLast10,
      status: "IN_PROGRESS",
      source: { in: ["WHATSAPP", "WEBSITE"] },
    },
  });
}

async function loadDismissedAt(
  tx: Prisma.TransactionClient,
  eventId: string,
  phoneLast10: string
): Promise<Date | null> {
  const row = await tx.partialRegistrationDismissal.findUnique({
    where: { eventId_phoneLast10: { eventId, phoneLast10 } },
    select: { dismissedAt: true },
  });
  return row?.dismissedAt ?? null;
}

function shouldReviveStartedAt(input: {
  dismissedAt: Date | null;
  callTime: Date;
  currentStartedAt: Date;
}): boolean {
  if (!input.dismissedAt) return false;
  if (input.callTime.getTime() <= input.dismissedAt.getTime()) return false;
  return input.currentStartedAt.getTime() <= input.dismissedAt.getTime();
}

export async function processExotelMissedCallDurable(
  input: ProcessInput
): Promise<ExotelMissedCallProcessOutcome> {
  if (!isPrismaRegistrationPersistence()) {
    throw new Error("exotel_requires_prisma_persistence");
  }

  const eventId = input.eventId?.trim() || CURRENT_EVENT_ID;
  const phoneLast10 = input.callerPhoneLast10;
  const now = new Date();

  try {
    return await prisma.$transaction(async (tx) => {
      try {
        await tx.exotelMissedCallReceipt.create({
          data: {
            callSid: input.callSid,
            phoneLast10,
            processedAt: now,
          },
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          return "duplicate_callback";
        }
        throw error;
      }

      if (await hasCompletedStudent(tx, eventId, phoneLast10)) {
        return "student_already_registered";
      }

      const otherChannel = await findInProgressNonTelephony(
        tx,
        eventId,
        phoneLast10
      );
      if (otherChannel) {
        return "lead_preserved_other_source";
      }

      const dismissedAt = await loadDismissedAt(tx, eventId, phoneLast10);

      const existingTelephony = await tx.registrationAttempt.findFirst({
        where: {
          eventId,
          phoneLast10,
          status: "IN_PROGRESS",
          source: "TELEPHONY",
        },
      });

      if (existingTelephony) {
        const startedAt = existingTelephony.startedAt;
        const revive = shouldReviveStartedAt({
          dismissedAt,
          callTime: input.callTime,
          currentStartedAt: startedAt,
        });
        await tx.registrationAttempt.update({
          where: { id: existingTelephony.id },
          data: {
            lastActivityAt: now,
            phone: phoneLast10,
            ...(revive ? { startedAt: input.callTime } : {}),
          },
        });
        return "lead_reused";
      }

      const attemptId = `rat-${generateId()}`;
      try {
        await tx.registrationAttempt.create({
          data: {
            id: attemptId,
            eventId,
            source: "TELEPHONY",
            status: "IN_PROGRESS",
            phone: phoneLast10,
            phoneLast10,
            lastStep: TELEPHONY_MISSED_CALL_ATTEMPT_STEP,
            startedAt: input.callTime,
            lastActivityAt: now,
            seminarInterests: [],
          },
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          const raced = await tx.registrationAttempt.findFirst({
            where: {
              eventId,
              phoneLast10,
              status: "IN_PROGRESS",
              source: "TELEPHONY",
            },
          });
          if (raced) {
            await tx.registrationAttempt.update({
              where: { id: raced.id },
              data: { lastActivityAt: now },
            });
            return "lead_reused";
          }
        }
        throw error;
      }

      return "lead_created";
    });
  } catch (error) {
    logExotelMissedCall("processing_failure", {
      callSid: input.callSid,
      phone: maskPhoneLast10(phoneLast10),
      message: error instanceof Error ? error.message : "unknown",
    });
    throw error;
  }
}