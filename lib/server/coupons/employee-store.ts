import { randomUUID } from "node:crypto";

import { Prisma } from "@/lib/generated/prisma/client";
import {
  parseEmployeeSpreadsheet,
  validateEmployeeInput,
  type ImportRejection,
  type ValidEmployee,
} from "@/lib/coupons/employees";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { assertEmployeeGroup } from "@/lib/server/coupons/employee-group-store";
import { prisma } from "@/lib/server/prisma";

export type CouponEmployeeRecord = {
  id: string;
  eventId: string;
  name: string;
  designation: string;
  institution: string;
  mobileNumber: string;
  mobileLast10: string;
  groupId: string | null;
  groupName: string | null;
};

function toRecord(row: {
  id: string;
  eventId: string;
  name: string;
  designation: string;
  institution: string;
  mobileNumber: string;
  mobileLast10: string;
  groupId?: string | null;
  group?: { name: string } | null;
}): CouponEmployeeRecord {
  return {
    id: row.id,
    eventId: row.eventId,
    name: row.name,
    designation: row.designation,
    institution: row.institution,
    mobileNumber: row.mobileNumber,
    mobileLast10: row.mobileLast10,
    groupId: row.groupId ?? null,
    groupName: row.group?.name ?? null,
  };
}

const activeEmployeeWhere = { deletedAt: null } as const;

export async function listCouponEmployees(
  search = "",
  eventId = CURRENT_EVENT_ID,
  group: "all" | "ungrouped" | string = "all"
): Promise<CouponEmployeeRecord[]> {
  const query = search.trim();
  const rows = await prisma.couponEmployee.findMany({
    where: {
      eventId,
      ...activeEmployeeWhere,
      ...(group === "ungrouped" ? { groupId: null } : group === "all" ? {} : { groupId: group }),
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { designation: { contains: query, mode: "insensitive" } },
              { institution: { contains: query, mode: "insensitive" } },
              { mobileNumber: { contains: query } },
              { mobileLast10: { contains: query } },
            ],
          }
        : {}),
    },
    include: { group: { select: { name: true } } },
    orderBy: [{ institution: "asc" }, { name: "asc" }],
  });
  return rows.map(toRecord);
}

export async function createCouponEmployee(
  input: Parameters<typeof validateEmployeeInput>[0] & { groupId?: string | null },
  eventId = CURRENT_EVENT_ID
): Promise<{ ok: true; employee: CouponEmployeeRecord } | { ok: false; status: number; error: string }> {
  const validated = validateEmployeeInput(input);
  if (!validated.ok) return { ok: false, status: 400, error: validated.error };
  const group = await assertEmployeeGroup(input.groupId, eventId);
  if (!group.ok) return group;
  return insertEmployee(validated.value, eventId, group.groupId);
}

function duplicateEmployeeMessage(name: string, groupName: string | null): string {
  const place = groupName ? ` in ${groupName}` : " (Ungrouped)";
  return `Mobile number already belongs to ${name}${place}. Existing employee details were not changed.`;
}

async function insertEmployee(
  value: ValidEmployee,
  eventId: string,
  groupId: string | null = null
): Promise<{ ok: true; employee: CouponEmployeeRecord } | { ok: false; status: number; error: string }> {
  const taken = await prisma.couponEmployee.findFirst({
    where: { eventId, mobileLast10: value.mobileLast10, ...activeEmployeeWhere },
    include: { group: { select: { name: true } } },
  });
  if (taken) {
    return {
      ok: false,
      status: 409,
      error: duplicateEmployeeMessage(taken.name, taken.group?.name ?? null),
    };
  }
  try {
    const row = await prisma.couponEmployee.create({
      data: {
        id: randomUUID(),
        eventId,
        name: value.name,
        designation: value.designation,
        institution: value.institution,
        mobileNumber: value.mobileNumber,
        mobileLast10: value.mobileLast10,
        groupId,
      },
      include: { group: { select: { name: true } } },
    });
    return { ok: true, employee: toRecord(row) };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const winner = await prisma.couponEmployee.findFirst({
        where: { eventId, mobileLast10: value.mobileLast10, ...activeEmployeeWhere },
        include: { group: { select: { name: true } } },
      });
      return {
        ok: false,
        status: 409,
        error: winner
          ? duplicateEmployeeMessage(winner.name, winner.group?.name ?? null)
          : "An employee with this mobile number already exists. Their details were not changed.",
      };
    }
    throw error;
  }
}

export async function updateCouponEmployee(
  id: string,
  input: Parameters<typeof validateEmployeeInput>[0],
  eventId = CURRENT_EVENT_ID
): Promise<{ ok: true; employee: CouponEmployeeRecord } | { ok: false; status: number; error: string }> {
  const validated = validateEmployeeInput(input);
  if (!validated.ok) return { ok: false, status: 400, error: validated.error };
  const existing = await prisma.couponEmployee.findFirst({
    where: { id, eventId, ...activeEmployeeWhere },
  });
  if (!existing) {
    return { ok: false, status: 404, error: "Employee was not found" };
  }
  if (existing.mobileLast10 !== validated.value.mobileLast10) {
    const taken = await prisma.couponEmployee.findFirst({
      where: {
        eventId,
        mobileLast10: validated.value.mobileLast10,
        ...activeEmployeeWhere,
        NOT: { id },
      },
    });
    if (taken) {
      return {
        ok: false,
        status: 409,
        error: "Another employee already uses this mobile number. Neither record was changed.",
      };
    }
  }
  const row = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM coupon_employees WHERE id = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
    return tx.couponEmployee.update({
      where: { id },
      data: {
        name: validated.value.name,
        designation: validated.value.designation,
        institution: validated.value.institution,
        mobileNumber: validated.value.mobileNumber,
        mobileLast10: validated.value.mobileLast10,
      },
      include: { group: { select: { name: true } } },
    });
  });
  return { ok: true, employee: toRecord(row) };
}

async function softDeleteEmployeeRow(
  id: string,
  eventId: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const existing = await prisma.couponEmployee.findFirst({
    where: { id, eventId, ...activeEmployeeWhere },
  });
  if (!existing) {
    return { ok: false, status: 404, error: "Employee was not found" };
  }
  const deletedAt = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM coupon_employees
        WHERE id = ${id} AND "eventId" = ${eventId} AND "deletedAt" IS NULL
        FOR UPDATE
      `;
      if (!locked[0]) {
        throw Object.assign(new Error("Employee not active"), { code: "EMPLOYEE_NOT_ACTIVE" });
      }
      await tx.couponEmployee.update({
        where: { id },
        data: { deletedAt },
      });
      const recipients = await tx.couponRecipient.findMany({
        where: { sourceKind: "employee", sourceEmployeeId: id },
        select: { coupons: { select: { id: true } } },
      });
      const couponIds = recipients.flatMap((row) => row.coupons.map((coupon) => coupon.id));
      if (couponIds.length > 0) {
        for (const couponId of couponIds) {
          await tx.$queryRaw`
            SELECT id FROM coupons WHERE id = ${couponId} FOR UPDATE
          `;
        }
        await tx.coupon.updateMany({
          where: { id: { in: couponIds }, revokedAt: null },
          data: { revokedAt: deletedAt },
        });
      }
    });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code: string }).code === "EMPLOYEE_NOT_ACTIVE"
    ) {
      return { ok: false, status: 404, error: "Employee was not found" };
    }
    throw error;
  }
  return { ok: true };
}

export async function softDeleteCouponEmployee(
  id: string,
  eventId = CURRENT_EVENT_ID
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  return softDeleteEmployeeRow(id, eventId);
}

export type BulkEmployeeDeleteResult = {
  deletedIds: string[];
  notFoundIds: string[];
};

export async function softDeleteCouponEmployees(
  ids: readonly string[],
  eventId = CURRENT_EVENT_ID
): Promise<BulkEmployeeDeleteResult> {
  const unique = [...new Set(ids.filter(Boolean))];
  const deletedIds: string[] = [];
  const notFoundIds: string[] = [];
  for (const id of unique) {
    const result = await softDeleteEmployeeRow(id, eventId);
    if (result.ok) deletedIds.push(id);
    else notFoundIds.push(id);
  }
  return { deletedIds, notFoundIds };
}

export async function importCouponEmployees(
  buffer: Buffer,
  eventId = CURRENT_EVENT_ID,
  groupId: string | null = null
): Promise<{ saved: CouponEmployeeRecord[]; rejected: ImportRejection[] }> {
  if (groupId) {
    const group = await assertEmployeeGroup(groupId, eventId);
    if (!group.ok) {
      return { saved: [], rejected: [{ row: 1, reason: group.error }] };
    }
  }
  const parsed = parseEmployeeSpreadsheet(buffer);
  const saved: CouponEmployeeRecord[] = [];
  const rejected = [...parsed.rejected];
  for (const item of parsed.accepted) {
    const existing = await prisma.couponEmployee.findFirst({
      where: { eventId, mobileLast10: item.value.mobileLast10, ...activeEmployeeWhere },
      include: { group: { select: { name: true } } },
    });
    if (existing) {
      rejected.push({
        row: item.row,
        reason: duplicateEmployeeMessage(existing.name, existing.group?.name ?? null),
      });
      continue;
    }
    const created = await insertEmployee(item.value, eventId, groupId);
    if (!created.ok) {
      rejected.push({ row: item.row, reason: created.error });
      continue;
    }
    saved.push(created.employee);
  }
  rejected.sort((a, b) => a.row - b.row);
  return { saved, rejected };
}