import type { BulkBatchDefaults } from "@/lib/bulk-registration/defaults";

export async function readBulkRegistrationForm(request: Request): Promise<
  | {
      ok: true;
      eventId: string;
      fileName: string;
      bytes: Buffer;
      defaults: Partial<BulkBatchDefaults>;
      sendEmail: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return { ok: false, status: 400, error: "Upload an .xlsx file." };
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return { ok: false, status: 400, error: "Upload an .xlsx file." };
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const eventId = String(form.get("eventId") ?? "").trim();
  if (!eventId) {
    return { ok: false, status: 400, error: "Select an event." };
  }

  let defaults: Partial<BulkBatchDefaults> = {};
  const rawDefaults = form.get("defaults");
  if (typeof rawDefaults === "string" && rawDefaults.trim()) {
    try {
      const parsed = JSON.parse(rawDefaults) as Partial<BulkBatchDefaults>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { ok: false, status: 400, error: "Batch defaults are not valid." };
      }
      defaults = parsed;
    } catch {
      return { ok: false, status: 400, error: "Batch defaults are not valid." };
    }
  }

  return {
    ok: true,
    eventId,
    fileName: file.name || "students.xlsx",
    bytes,
    defaults,
    sendEmail: String(form.get("sendEmail") ?? "") === "true",
  };
}
