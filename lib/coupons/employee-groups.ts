const RESERVED = new Set(["ungrouped", "all employees"]);

export function normalizeEmployeeGroupName(
  value: string
): { ok: true; name: string; normalizedName: string } | { ok: false; error: string } {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Enter a group name" };
  if (name.length > 80) return { ok: false, error: "Group names can be at most 80 characters" };
  const normalizedName = name.toLowerCase();
  if (RESERVED.has(normalizedName)) {
    return { ok: false, error: "That name is reserved for the employee list" };
  }
  return { ok: true, name, normalizedName };
}
