import { randomUUID } from "node:crypto";

import { normalizeEmployeeGroupName } from "@/lib/coupons/employee-groups";
import { CURRENT_EVENT_ID } from "@/lib/current-events";
import { prisma } from "@/lib/server/prisma";

export type EmployeeGroupSummary = {
  id: string;
  eventId: string;
  name: string;
  employeeCount: number;
};

export async function listEmployeeGroups(eventId = CURRENT_EVENT_ID): Promise<{
  groups: EmployeeGroupSummary[];
  ungroupedCount: number;
  totalCount: number;
}> {
  const [groups, groupedCounts, ungroupedCount, totalCount] = await Promise.all([
    prisma.couponEmployeeGroup.findMany({
      where: { eventId },
      orderBy: { name: "asc" },
    }),
    prisma.couponEmployee.groupBy({
      by: ["groupId"],
      where: { eventId, deletedAt: null, groupId: { not: null } },
      _count: { _all: true },
    }),
    prisma.couponEmployee.count({ where: { eventId, deletedAt: null, groupId: null } }),
    prisma.couponEmployee.count({ where: { eventId, deletedAt: null } }),
  ]);
  const counts = new Map(groupedCounts.map((row) => [row.groupId, row._count._all]));
  return {
    groups: groups.map((group) => ({
      id: group.id,
      eventId: group.eventId,
      name: group.name,
      employeeCount: counts.get(group.id) ?? 0,
    })),
    ungroupedCount,
    totalCount,
  };
}

export async function createEmployeeGroup(name: string, eventId = CURRENT_EVENT_ID) {
  const parsed = normalizeEmployeeGroupName(name);
  if (!parsed.ok) return { ok: false as const, status: 400, error: parsed.error };
  const existing = await prisma.couponEmployeeGroup.findFirst({
    where: { eventId, normalizedName: parsed.normalizedName },
  });
  if (existing) return { ok: false as const, status: 409, error: "A group with that name already exists" };
  const group = await prisma.couponEmployeeGroup.create({
    data: {
      id: randomUUID(),
      eventId,
      name: parsed.name,
      normalizedName: parsed.normalizedName,
    },
  });
  return { ok: true as const, group };
}

export async function renameEmployeeGroup(id: string, name: string, eventId = CURRENT_EVENT_ID) {
  const parsed = normalizeEmployeeGroupName(name);
  if (!parsed.ok) return { ok: false as const, status: 400, error: parsed.error };
  const current = await prisma.couponEmployeeGroup.findFirst({ where: { id, eventId } });
  if (!current) return { ok: false as const, status: 404, error: "Group was not found for this event" };
  const clash = await prisma.couponEmployeeGroup.findFirst({
    where: { eventId, normalizedName: parsed.normalizedName, NOT: { id } },
  });
  if (clash) return { ok: false as const, status: 409, error: "A group with that name already exists" };
  const group = await prisma.couponEmployeeGroup.update({
    where: { id },
    data: { name: parsed.name, normalizedName: parsed.normalizedName },
  });
  return { ok: true as const, group };
}

export async function deleteEmployeeGroup(id: string, eventId = CURRENT_EVENT_ID) {
  const current = await prisma.couponEmployeeGroup.findFirst({ where: { id, eventId } });
  if (!current) return { ok: false as const, status: 404, error: "Group was not found for this event" };
  const movedEmployees = await prisma.couponEmployee.count({
    where: { groupId: id, deletedAt: null },
  });
  await prisma.couponEmployeeGroup.delete({ where: { id } });
  return { ok: true as const, movedEmployees, name: current.name };
}

export async function moveEmployeesToGroup(input: {
  employeeIds: string[];
  groupId: string | null;
  eventId?: string;
}) {
  const eventId = input.eventId ?? CURRENT_EVENT_ID;
  const ids = [...new Set(input.employeeIds.filter(Boolean))];
  if (ids.length === 0) return { ok: false as const, status: 400, error: "Select at least one employee" };
  if (input.groupId) {
    const group = await prisma.couponEmployeeGroup.findFirst({
      where: { id: input.groupId, eventId },
    });
    if (!group) return { ok: false as const, status: 400, error: "That group does not belong to this event" };
  }
  const employees = await prisma.couponEmployee.findMany({
    where: { id: { in: ids }, eventId, deletedAt: null },
    select: { id: true },
  });
  if (employees.length !== ids.length) {
    return { ok: false as const, status: 409, error: "One or more employees are no longer in this event" };
  }
  await prisma.couponEmployee.updateMany({
    where: { id: { in: ids }, eventId, deletedAt: null },
    data: { groupId: input.groupId },
  });
  return { ok: true as const, moved: ids.length };
}

export async function assertEmployeeGroup(groupId: string | null | undefined, eventId: string) {
  if (!groupId) return { ok: true as const, groupId: null as string | null };
  const group = await prisma.couponEmployeeGroup.findFirst({ where: { id: groupId, eventId } });
  if (!group) return { ok: false as const, status: 400, error: "That group does not belong to this event" };
  return { ok: true as const, groupId: group.id, groupName: group.name };
}
