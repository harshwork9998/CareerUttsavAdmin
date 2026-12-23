import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const listDueMock = vi.fn();
const rescheduleMock = vi.fn();
const insertMock = vi.fn();
const findManyMock = vi.fn();
const triggerCountMock = vi.fn();

vi.mock("@/lib/server/whatsapp/whatsapp-post-registration-store", () => ({
  cancelPostRegistrationGrowthTrigger: vi.fn(),
  claimPostRegistrationGrowthTrigger: vi.fn(),
  renewPostRegistrationGrowthClaim: vi.fn(),
  listDuePostRegistrationGrowthTriggers: (...args: unknown[]) => listDueMock(...args),
  rescheduleOverdueGrowthSequences: (...args: unknown[]) => rescheduleMock(...args),
  loadWhatsAppConversationLastInboundAt: vi.fn(),
  markPostRegistrationGrowthTriggerSent: vi.fn(),
  postRegistrationGrowthDispatchBlockReason: vi.fn(),
  releasePostRegistrationGrowthTrigger: vi.fn(),
  insertPostRegistrationGrowthTriggers: (...args: unknown[]) => insertMock(...args),
}));

vi.mock("@/lib/server/prisma", () => ({
  prisma: {
    whatsAppRegistrationConversation: {
      findMany: (...args: unknown[]) => findManyMock(...args),
    },
    whatsAppPostRegistrationTrigger: {
      count: (...args: unknown[]) => triggerCountMock(...args),
    },
    registration: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/server/whatsapp/whatsapp-conversation-store", () => ({
  loadWhatsAppConversationRecordByWaId: vi.fn(),
}));

vi.mock("@/lib/server/whatsapp/whatsapp-bot-dispatcher", () => ({
  dispatchWhatsAppBotActions: vi.fn(),
}));

const original = process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED;

function restoreFlag(): void {
  if (original === undefined) {
    delete process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED;
  } else {
    process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED = original;
  }
}

describe("post-registration growth kill switch execution paths", () => {
  beforeEach(() => {
    listDueMock.mockReset();
    rescheduleMock.mockReset();
    insertMock.mockReset();
    findManyMock.mockReset();
    triggerCountMock.mockReset();
    listDueMock.mockResolvedValue([]);
    rescheduleMock.mockResolvedValue(0);
    insertMock.mockResolvedValue(undefined);
    findManyMock.mockResolvedValue([]);
    triggerCountMock.mockResolvedValue(0);
  });

  afterEach(async () => {
    restoreFlag();
    const { stopPostRegistrationGrowthWorkerForTests } = await import(
      "@/lib/server/whatsapp/whatsapp-post-registration-worker"
    );
    stopPostRegistrationGrowthWorkerForTests();
    vi.useRealTimers();
  });

  it("does not recover, reschedule, or list due growth messages when disabled", async () => {
    process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED = "false";
    const { processPostRegistrationGrowthTriggers } = await import(
      "@/lib/server/whatsapp/whatsapp-post-registration-processor"
    );

    const result = await processPostRegistrationGrowthTriggers(
      new Date("2026-12-23T10:00:00.000Z")
    );

    expect(result).toMatchObject({
      checked: 0,
      recoveryExamined: 0,
      sentInstagram: 0,
    });
    expect(findManyMock).not.toHaveBeenCalled();
    expect(triggerCountMock).not.toHaveBeenCalled();
    expect(rescheduleMock).not.toHaveBeenCalled();
    expect(listDueMock).not.toHaveBeenCalled();
  });

  it("does not query conversations or trigger counts during recovery when disabled", async () => {
    process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED = "false";
    const { recoverMissingPostRegistrationGrowthSchedules } = await import(
      "@/lib/server/whatsapp/whatsapp-post-registration-recovery"
    );

    const result = await recoverMissingPostRegistrationGrowthSchedules(
      new Date("2026-12-23T10:00:00.000Z")
    );

    expect(result.examined).toBe(0);
    expect(findManyMock).not.toHaveBeenCalled();
    expect(triggerCountMock).not.toHaveBeenCalled();
  });

  it("does not create growth schedules when disabled", async () => {
    process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED = "false";
    const { schedulePostRegistrationGrowthTriggers } = await import(
      "@/lib/server/whatsapp/whatsapp-post-registration-schedule"
    );

    const result = await schedulePostRegistrationGrowthTriggers({
      waId: "919876543210",
      registrationId: "reg-001",
      completedAt: new Date("2026-12-23T10:00:00.000Z"),
      conversation: {
        waId: "919876543210",
        status: "COMPLETED",
        currentStep: "COMPLETED",
        studentName: "Aarav Sharma",
        email: "aarav@example.com",
        classLabel: "Class 10",
        gender: "Male",
        board: "CBSE",
        interestedStream: "Science",
        college: "NPS",
        city: "Bangalore",
        selectedSeminarIds: ["sem-001"],
        completedRegistrationId: "reg-001",
      },
    });

    expect(result).toEqual({ scheduled: false, reason: "growth_disabled" });
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("does not start the polling worker when disabled", async () => {
    process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED = "false";
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(global, "setInterval");
    const { startPostRegistrationGrowthWorker } = await import(
      "@/lib/server/whatsapp/whatsapp-post-registration-worker"
    );

    startPostRegistrationGrowthWorker();

    expect(setIntervalSpy).not.toHaveBeenCalled();
    setIntervalSpy.mockRestore();
  });

  it("starts the polling worker when the flag is absent", async () => {
    delete process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED;
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(global, "setInterval");
    const { startPostRegistrationGrowthWorker } = await import(
      "@/lib/server/whatsapp/whatsapp-post-registration-worker"
    );

    startPostRegistrationGrowthWorker();

    expect(setIntervalSpy).toHaveBeenCalledOnce();
    setIntervalSpy.mockRestore();
  });

  it("still recovers and lists due growth work when the flag is absent", async () => {
    delete process.env.WHATSAPP_POST_REGISTRATION_GROWTH_ENABLED;
    const { processPostRegistrationGrowthTriggers } = await import(
      "@/lib/server/whatsapp/whatsapp-post-registration-processor"
    );

    await processPostRegistrationGrowthTriggers(new Date("2026-12-23T10:00:00.000Z"));

    expect(findManyMock).toHaveBeenCalledOnce();
    expect(rescheduleMock).toHaveBeenCalledOnce();
    expect(listDueMock).toHaveBeenCalledOnce();
  });
});
