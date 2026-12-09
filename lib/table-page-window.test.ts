import { describe, expect, it } from "vitest";

import { DEFAULT_TABLE_PAGE_SIZE, tablePageWindow } from "@/constants";

describe("default admin table pagination", () => {
  it("uses 50 records per page", () => {
    expect(DEFAULT_TABLE_PAGE_SIZE).toBe(50);
  });

  it("pages 506 records as 1–50, 51–100, and 501–506 across 11 pages", () => {
    expect(tablePageWindow(1, 506)).toEqual({
      totalPages: 11,
      start: 0,
      startItem: 1,
      endItem: 50,
    });
    expect(tablePageWindow(2, 506)).toEqual({
      totalPages: 11,
      start: 50,
      startItem: 51,
      endItem: 100,
    });
    expect(tablePageWindow(11, 506)).toEqual({
      totalPages: 11,
      start: 500,
      startItem: 501,
      endItem: 506,
    });
  });
});
