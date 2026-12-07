import { describe, expect, it } from "vitest";

import { BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL } from "@/lib/partner-stall-fabrication";
import { sanitizePartnerEmailHtml } from "@/lib/server/partner-email-html-sanitize";

describe("sanitizePartnerEmailHtml", () => {
  it("preserves table layout, inline styles, formatting and safe links", () => {
    const raw = `<table role="presentation" style="background:#FBFAF3;">
      <tr><td style="font-weight:700;">
        <p><strong>Bold</strong> <em>italic</em> <u>underline</u></p>
        <ul><li>Item</li></ul>
        <a href="${BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL}">PDF</a>
        <img src="cid:career-uttsav-logo" width="168" />
      </td></tr>
    </table>`;
    const cleaned = sanitizePartnerEmailHtml(raw);
    expect(cleaned).toContain("<table");
    expect(cleaned).toContain("background:#FBFAF3");
    expect(cleaned).toContain("<strong>Bold</strong>");
    expect(cleaned).toContain("<em>italic</em>");
    expect(cleaned).toContain("<u>underline</u>");
    expect(cleaned).toContain("<li>Item</li>");
    expect(cleaned).toContain(BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL);
    expect(cleaned).toContain('cid:career-uttsav-logo');
  });

  it("removes script tags and javascript hrefs", () => {
    const cleaned = sanitizePartnerEmailHtml(
      `<table><tr><td>Safe</td></tr></table><script>alert(1)</script><a href="javascript:alert(1)">x</a>`
    );
    expect(cleaned).not.toContain("<script");
    expect(cleaned).not.toContain("javascript:");
  });
});