import {
  CAREER_UTTSAV_2026_SEMINAR_IDS,
  getCareerUttsav2026SeminarById,
} from "@/lib/career-uttsav-2026-seminar-catalogue";
import { BULK_STUDENT_COLUMNS } from "@/lib/bulk-registration/constants";

export type BulkSeminarColumn = {
  id: string;
  header: string;
  title: string;
};

const catalogueOrder = new Map(
  CAREER_UTTSAV_2026_SEMINAR_IDS.map((id, index) => [id, index])
);

export function bulkSeminarColumns(
  seminars: Array<{ id: string; title: string }>
): BulkSeminarColumn[] {
  const sorted = [...seminars].sort((left, right) => {
    const leftOrder = catalogueOrder.get(left.id) ?? 1000;
    const rightOrder = catalogueOrder.get(right.id) ?? 1000;
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return left.title.localeCompare(right.title);
  });

  const used = new Set<string>();
  return sorted.map((seminar) => {
    const catalogue = getCareerUttsav2026SeminarById(seminar.id);
    let header = catalogue?.mainTitle?.trim() || seminar.title.trim();
    if (used.has(header)) {
      header = `${header} (${seminar.id})`;
    }
    used.add(header);
    return {
      id: seminar.id,
      header,
      title: seminar.title.trim(),
    };
  });
}

export function bulkTemplateHeaders(seminars: Array<{ id: string; title: string }>): string[] {
  return [
    ...BULK_STUDENT_COLUMNS.map((column) => column.header),
    ...bulkSeminarColumns(seminars).map((column) => column.header),
  ];
}
