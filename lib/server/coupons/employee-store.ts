import { randomUUID } from "node:crypto";

import { Prisma } from "@/lib/generated/prisma/client";
import {
  parseEmployeeSpreadsheet,
  validateEmployeeInput,
  type ImportRejection,
  type ValidEmployee,
} from "@/lib/coupons/employees";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { prisma } from "@/lib/server/prisma";

export type CouponEmployeeRecord = {
  id: string;
  eventId: string;
  name: string;
  designation: string;
  institution: string;
  mobileNumber: string;
  mobileLast10: string;
};

function toRecord(row: {
  id: string;
  eventId: string;
  name: string;
  designation: string;
  institution: string;
  mobileNumber: string;
  mobileLast10: string;
}): CouponEmployeeRecord {
  return row;
}

export async function listCouponEmployees(
  search = "",
  eventId = CURRENT_EVENT_ID
): Promise<CouponEmployeeRecord[]> {
  const query = search.trim();
  const rows = await prisma.couponEmployee.findMany({
    where: {
      eventId,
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
    orderBy: [{ institution: "asc" }, { name: "asc" }],
  });
  return rows.map(toRecord);
}

export async function createCouponEmployee(
  input: Parameters<typeof validateEmployeeInput>[0],
  eventId = CURRENT_EVENT_ID
): Promise<{ ok: true; employee: CouponEmployeeRecord } | { ok: false; status: number; error: string }> {
  const validated = validateEmployeeInput(input);
  if (!validated.ok) return { ok: false, status: 400, error: validated.error };
  return insertEmployee(validated.value, eventId);
}

async function insertEmployee(
  value: ValidEmployee,
  eventId: string
): Promise<{ ok: true; employee: CouponEmployeeRecord } | { ok: false; status: number; error: string }> {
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
      },
    });
    return { ok: true, employee: toRecord(row) };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return {
        ok: false,
        status: 409,
        error: "An employee with this mobile number already exists. Their details were not changed.",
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
  const existing = await prisma.couponEmployee.findUnique({ where: { id } });
  if (!existing || existing.eventId !== eventId) {
    return { ok: false, status: 404, error: "Employee was not found" };
  }
  if (existing.mobileLast10 !== validated.value.mobileLast10) {
    const taken = await prisma.couponEmployee.findUnique({
      where: {
        eventId_mobileLast10: { eventId, mobileLast10: validated.value.mobileLast10 },
      },
    });
    if (taken && taken.id !== id) {
      return {
        ok: false,
        status: 409,
        error: "Another employee already uses this mobile number. Neither record was changed.",
      };
    }
  }
  const row = await prisma.couponEmployee.update({
    where: { id },
    data: {
      name: validated.value.name,
      designation: validated.value.designation,
      institution: validated.value.institution,
      mobileNumber: validated.value.mobileNumber,
      mobileLast10: validated.value.mobileLast10,
    },
  });
  return { ok: true, employee: toRecord(row) };
}

export async function importCouponEmployees(
  buffer: Buffer,
  eventId = CURRENT_EVENT_ID
): Promise<{ saved: CouponEmployeeRecord[]; rejected: ImportRejection[] }> {
  const parsed = parseEmployeeSpreadsheet(buffer);
  const saved: CouponEmployeeRecord[] = [];
  const rejected = [...parsed.rejected];
  for (const item of parsed.accepted) {
    const existing = await prisma.couponEmployee.findUnique({
      where: { eventId_mobileLast10: { eventId, mobileLast10: item.value.mobileLast10 } },
    });
    if (existing) {
      rejected.push({
        row: item.row,
        reason: `Mobile number already belongs to ${existing.name}. Existing employee details were not changed.`,
      });
      continue;
    }
    const created = await insertEmployee(item.value, eventId);
    if (!created.ok) {
      rejected.push({ row: item.row, reason: created.error });
      continue;
    }
    saved.push(created.employee);
  }
  rejected.sort((a, b) => a.row - b.row);
  return { saved, rejected };
}
