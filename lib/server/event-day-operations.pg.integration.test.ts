/**
 * Event-day coupon search and on-spot registration against disposable PostgreSQL.
 * Skips unless CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL points at career_uttsav_batch1_test.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const welcome = vi.hoisted(() =>
  vi.fn(async () => ({
    ok: true as const,
    id: "test-email",
    durationMs: 1,
    outcome: "accepted" as const,
  }))
);
const whatsapp = vi.hoisted(() => vi.fn(async () => ({ scheduled: false, reason: "test" })));

vi.mock("@/lib/server/student-registration-email", () => ({
  sendStudentWelcomeEmail: welcome,
}));

vi.mock("@/lib/server/whatsapp/whatsapp-post-registration-schedule", () => ({
  schedulePostRegistrationGrowthTriggers: whatsapp,
}));

import { eventDayAttendance } from "@/lib/registration-attendance";
import { searchFoodRecipients, redeemFoodCouponManually } from "@/lib/server/coupons/food-manual";
import { createCouponEmployee } from "@/lib/server/coupons/employee-store";
import { issueCouponPairs } from "@/lib/server/coupons/issue";
import { registerOnSpotStudent } from "@/lib/server/on-spot-registration";
import { prisma } from "@/lib/server/prisma";
import { checkInPrismaRegistration } from "@/lib/server/registration-prisma-store";
import { createPrismaRegistration } from "@/lib/server/registration-prisma-store";
import { listEventsForApi } from "@/lib/server/event-service";

const testUrl = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL?.trim();

function assertDisposable(url: string): void {
  const parsed = new URL(url);
  if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("Event-day tests refuse a non-local database host");
  }
  if (parsed.pathname.replace(/^\//, "") !== "career_uttsav_batch1_test") {
    throw new Error("Event-day tests refuse a database other than career_uttsav_batch1_test");
  }
}

if (testUrl) {
  assertDisposable(testUrl);
  process.env.REGISTRATION_PERSISTENCE = "prisma";
}
const describePg = testUrl ? describe : describe.skip;

const day1 = new Date("2026-12-19T04:30:00.000Z");
const day2 = new Date("2026-12-20T04:30:00.000Z");

function phone(): string {
  return `9${String(Math.floor(100000000 + Math.random() * 899999999)).slice(0, 9)}`;
}

function student(overrides: Record<string, unknown> = {}) {
  return {
    studentName: "On Spot Student",
    college: "River College",
    classLabel: "Class 10",
    interestedStream: "Science",
    board: "CBSE",
    gender: "Female",
    city: "Bengaluru",
    seminarIds: [] as string[],
    selectedDate: "2026-12-19",
    sendConfirmationEmail: false,
    now: day1,
    ...overrides,
  };
}

describePg("event-day operations (PostgreSQL)", () => {
  const zone2 = `ops-zone2-${randomUUID()}`;
  const zone1 = `ops-zone1-${randomUUID()}`;
  const phones: string[] = [];
  const partnerIds: string[] = [];
  const seminarIds: string[] = [];
  const employeeIds: string[] = [];
  let registrationCount = 0;

  beforeAll(async () => {
    const event = await prisma.event.findUnique({ where: { id: "evt-001" } });
    if (!event) throw new Error("Disposable database is missing evt-001");
    registrationCount = event.registrationCount;
    const now = new Date();
    await prisma.adminUser.createMany({
      data: [
        {
          id: zone2,
          name: "Zone 2",
          email: `${zone2}@test.local`,
          role: "food_operator",
          roleId: "role-food-operator",
          status: "Active",
          passwordHash: "test",
          createdAt: now,
          updatedAt: now,
          foodOperatorZone: "ZONE_2",
        },
        {
          id: zone1,
          name: "Zone 1",
          email: `${zone1}@test.local`,
          role: "food_operator",
          roleId: "role-food-operator",
          status: "Active",
          passwordHash: "test",
          createdAt: now,
          updatedAt: now,
          foodOperatorZone: "ZONE_1",
        },
      ],
    });
    const day1Seminar = `sem-ops-d1-${randomUUID()}`;
    const day2Seminar = `sem-ops-d2-${randomUUID()}`;
    seminarIds.push(day1Seminar, day2Seminar);
    await prisma.seminar.createMany({
      data: [
        { id: day1Seminar, eventId: "evt-001", title: "Ops Day 1", date: "2026-12-19", startTime: "10:00", endTime: "11:00", hall: 1 },
        { id: day2Seminar, eventId: "evt-001", title: "Ops Day 2", date: "2026-12-20", startTime: "10:00", endTime: "11:00", hall: 2 },
      ],
    });
  });

  afterAll(async () => {
    if (phones.length > 0) {
      await prisma.registrationAttendance.deleteMany({
        where: { registration: { phoneLast10: { in: phones } } },
      });
      await prisma.registrationSeminar.deleteMany({
        where: { registration: { phoneLast10: { in: phones } } },
      });
      await prisma.registrationAttempt.deleteMany({ where: { phoneLast10: { in: phones } } });
      await prisma.registration.deleteMany({ where: { phoneLast10: { in: phones } } });
      await prisma.couponRecipient.deleteMany({ where: { mobileLast10: { in: phones } } });
      await prisma.couponEmployee.deleteMany({ where: { mobileLast10: { in: phones } } });
    }
    if (partnerIds.length > 0) {
      await prisma.partner.deleteMany({ where: { id: { in: partnerIds } } });
    }
    if (seminarIds.length > 0) {
      await prisma.seminar.deleteMany({ where: { id: { in: seminarIds } } });
    }
    await prisma.adminUser.deleteMany({ where: { id: { in: [zone1, zone2] } } });
    await prisma.event.update({
      where: { id: "evt-001" },
      data: { registrationCount },
    });
  });

  it("searches employees and representatives in the operator zone without exposing tokens", async () => {
    const employeePhone = phone();
    const plainPhone = phone();
    const representativePhone = phone();
    phones.push(employeePhone, plainPhone, representativePhone);
    const named = await createCouponEmployee({
      name: "Ops Search Employee",
      designation: "Teacher",
      institution: "River College",
      mobileNumber: employeePhone,
    });
    const plain = await createCouponEmployee({
      name: "Ops Unissued",
      designation: "Volunteer",
      institution: "River College",
      mobileNumber: plainPhone,
    });
    expect(named.ok && plain.ok).toBe(true);
    if (named.ok) employeeIds.push(named.employee.id);
    if (plain.ok) employeeIds.push(plain.employee.id);
    const issued = await issueCouponPairs("evt-001", [
      {
        name: "Ops Search Employee",
        designation: "Teacher",
        institution: "River College",
        phone: employeePhone,
        sourceKind: "employee",
        sourceEmployeeId: named.ok ? named.employee.id : undefined,
      },
    ]);
    const lunchToken = issued.issued[0]?.lunchToken ?? "";
    await prisma.coupon.updateMany({
      where: { recipient: { mobileLast10: employeePhone }, mealType: "LUNCH" },
      data: { deliveryStatus: "FAILED", failedAt: new Date() },
    });
    const partnerId = `ops-partner-${randomUUID()}`;
    partnerIds.push(partnerId);
    await prisma.partner.create({
      data: {
        id: partnerId,
        name: "Ops University",
        stage: "Qualified",
        primaryContact: {},
        secondaryContact: {},
        stageRemarks: [],
        meetings: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        portalRepresentatives: [
          {
            eventId: "evt-001",
            representatives: [
              { name: "Ops Representative", designation: "Dean", phone: representativePhone },
            ],
          },
        ],
      },
    });

    const byName = await searchFoodRecipients({ query: "Ops Search", operatorZone: "ZONE_2", now: day1 });
    expect(byName.results.map((row) => row.mobileLast10)).toContain(employeePhone);
    expect(JSON.stringify(byName)).not.toContain(lunchToken);
    expect(JSON.stringify(byName)).not.toMatch(/qrPayload|token/i);

    const byMobile = await searchFoodRecipients({ query: plainPhone.slice(0, 6), operatorZone: "ZONE_2", now: day1 });
    expect(byMobile.results.some((row) => row.mobileLast10 === plainPhone && row.lunch.label === "Not issued")).toBe(true);

    const otherZone = await searchFoodRecipients({ query: "Ops Representative", operatorZone: "ZONE_2", now: day1 });
    expect(otherZone.results).toEqual([]);
    const sameZone = await searchFoodRecipients({ query: "Ops Representative", operatorZone: "ZONE_1", now: day1 });
    expect(sameZone.results[0]?.institution).toBe("Ops University");
    expect(sameZone.results[0]?.lunch.label).toBe("Not issued");

    const key = randomUUID();
    const redeemed = await redeemFoodCouponManually({
      operatorId: zone2,
      operatorZone: "ZONE_2",
      mobileLast10: employeePhone,
      meal: "LUNCH",
      idempotencyKey: key,
      now: day1,
    });
    const replay = await redeemFoodCouponManually({
      operatorId: zone2,
      operatorZone: "ZONE_2",
      mobileLast10: employeePhone,
      meal: "LUNCH",
      idempotencyKey: key,
      now: day1,
    });
    const second = await redeemFoodCouponManually({
      operatorId: zone2,
      operatorZone: "ZONE_2",
      mobileLast10: employeePhone,
      meal: "LUNCH",
      idempotencyKey: randomUUID(),
      now: day1,
    });
    expect(redeemed.outcome).toBe("redeemed");
    expect(replay.outcome).toBe("redeemed");
    expect(second.outcome).toBe("already_redeemed");
    const missing = await redeemFoodCouponManually({
      operatorId: zone2,
      operatorZone: "ZONE_2",
      mobileLast10: plainPhone,
      meal: "LUNCH",
      idempotencyKey: randomUUID(),
      now: day1,
    });
    expect(missing.outcome).toBe("not_issued");

    await prisma.coupon.updateMany({
      where: { recipient: { mobileLast10: employeePhone }, mealType: "SNACKS" },
      data: { revokedAt: new Date() },
    });
    const revoked = await redeemFoodCouponManually({
      operatorId: zone2,
      operatorZone: "ZONE_2",
      mobileLast10: employeePhone,
      meal: "SNACKS",
      idempotencyKey: randomUUID(),
      now: day1,
    });
    expect(revoked.outcome).toBe("revoked");
    const delivery = await prisma.coupon.findFirst({
      where: { recipient: { mobileLast10: employeePhone }, mealType: "LUNCH" },
      select: { deliveryStatus: true },
    });
    expect(delivery?.deliveryStatus).toBe("FAILED");
  });

  it("registers and checks in atomically, then recovers a lost response without a second email", async () => {
    const mobile = phone();
    const other = phone();
    phones.push(mobile, other);
    const attemptId = `rat-ops-${randomUUID()}`;
    await prisma.registrationAttempt.create({
      data: {
        id: attemptId,
        eventId: "evt-001",
        source: "WEBSITE",
        status: "IN_PROGRESS",
        phone: mobile,
        phoneLast10: mobile,
        lastStep: "YOU",
        startedAt: new Date(),
        lastActivityAt: new Date(),
        seminarInterests: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });
    const operationId = randomUUID();
    welcome.mockClear();
    whatsapp.mockClear();
    const created = await registerOnSpotStudent({
      ...student({
        phone: `+91 ${mobile.slice(0, 5)}-${mobile.slice(5)}`,
        seminarIds: [seminarIds[0]],
        email: "ops-student@example.com",
        sendConfirmationEmail: true,
      }),
      eventId: "evt-001",
      operationId,
      operatorId: null,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.replay).toBe(false);
    expect(created.registration.status).toBe("Checked In");
    expect(created.registration.registrationNumber).toBeTruthy();
    expect(eventDayAttendance(created.registration.attendanceDates ?? [])).toEqual({
      day1: true,
      day2: false,
    });
    expect(welcome).toHaveBeenCalledTimes(1);
    expect(whatsapp).not.toHaveBeenCalled();
    const attempt = await prisma.registrationAttempt.findUnique({ where: { id: attemptId } });
    expect(attempt?.status).toBe("ABANDONED");

    welcome.mockClear();
    const replay = await registerOnSpotStudent({
      ...student({ phone: mobile, email: "ops-student@example.com", sendConfirmationEmail: true, seminarIds: [seminarIds[0]] }),
      eventId: "evt-001",
      operationId,
      operatorId: null,
    });
    expect(replay.ok && replay.replay).toBe(true);
    expect(welcome).not.toHaveBeenCalled();

    const duplicate = await registerOnSpotStudent({
      ...student({ phone: mobile }),
      eventId: "evt-001",
      operationId: randomUUID(),
      operatorId: null,
    });
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.body.code).toBe("already_registered");

    const blank = await registerOnSpotStudent({
      ...student({ phone: other, studentName: "Second Student" }),
      eventId: "evt-001",
      operationId: randomUUID(),
      operatorId: null,
    });
    expect(blank.ok).toBe(true);
    if (blank.ok) {
      const stored = await prisma.registration.findUnique({
        where: { id: blank.registration.id },
        select: { email: true, emailNormalized: true },
      });
      expect(stored?.email).toBeNull();
      expect(stored?.emailNormalized).toBeNull();
    }

    const day2Check = await checkInPrismaRegistration({
      eventId: "evt-001",
      registrationId: created.registration.id,
      now: day2,
    });
    expect(day2Check.outcome).toBe("checked_in");
    if (day2Check.outcome === "checked_in") {
      expect(eventDayAttendance(day2Check.registration.attendanceDates ?? [])).toEqual({
        day1: true,
        day2: true,
      });
      expect(day2Check.registration.checkInTime).toBe(created.registration.checkInTime);
    }
    const sameDay = await checkInPrismaRegistration({
      eventId: "evt-001",
      registrationId: created.registration.id,
      now: day1,
    });
    expect(sameDay.outcome).toBe("already_checked_in");

    const future = await registerOnSpotStudent({
      ...student({ phone: phone(), selectedDate: "2026-12-20" }),
      eventId: "evt-001",
      operationId: randomUUID(),
      operatorId: null,
    });
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.body.code).toBe("date_unavailable");

    const crossDate = await registerOnSpotStudent({
      ...student({ phone: phone(), seminarIds: [seminarIds[1]] }),
      eventId: "evt-001",
      operationId: randomUUID(),
      operatorId: null,
    });
    expect(crossDate.ok).toBe(false);

    const events = await listEventsForApi();
    const event = events.find((row) => row.id === "evt-001");
    expect(event).toBeTruthy();
    const rollbackPhone = phone();
    phones.push(rollbackPhone);
    await expect(
      createPrismaRegistration(
        {
          kind: "student",
          eventId: "evt-001",
          studentName: "Rollback Student",
          email: "",
          phone: rollbackPhone,
          college: "River College",
          classLabel: "Class 10",
          interestedStream: "Science",
          board: "CBSE",
          gender: "Female",
          city: "Bengaluru",
        },
        event!,
        {
          source: "DIRECT_ENTRY",
          blankOptionalsAsNull: true,
          seminarIds: [],
          attendance: {
            now: day1,
            expectedDate: "2026-12-19",
            operatorId: "missing-operator",
          },
        }
      )
    ).rejects.toThrow();
    const leftover = await prisma.registration.findFirst({ where: { phoneLast10: rollbackPhone } });
    expect(leftover).toBeNull();
  });
});
