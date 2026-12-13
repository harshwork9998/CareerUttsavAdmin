import {
  BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL,
  type StallFabricationSpec,
} from "@/lib/partner-stall-fabrication";
import type { EnrichedStallAllocation } from "@/lib/partner-stall-allocation";
import {
  escapePartnerEmailHtml,
  partnerEmailCta,
  renderPartnerEmailDocument,
} from "@/lib/server/partner-email-layout";

export const STALL_ALLOCATION_EMAIL_SUBJECT =
  "Career Uttsav Bengaluru 2026 | Stall Allocation & Participation Details";

export type StallAllocationEmailDraft = {
  institutionName: string;
  fasciaName?: string;
  stalls: EnrichedStallAllocation[];
  includeLogo: boolean;
};

function wallSpecHtml(wall: StallFabricationSpec["backWall"], align: "left" | "right") {
  const alignAttr = align === "right" ? "right" : "left";
  const textAlign = align === "right" ? "text-align:right;" : "";
  const label = `${wall.label} · ${wall.quantity} wall${wall.quantity === 1 ? "" : "s"}`;
  return `<td width="50%" valign="top" align="${alignAttr}" style="padding:8px ${align === "left" ? "8px 0 0 0" : "0 0 0 8px"};font-family:Arial,Helvetica,sans-serif;line-height:1.35;${textAlign}">
                          <div style="font-size:12px;color:#6B6775;font-weight:700;">${escapePartnerEmailHtml(label)}</div>
                          <div style="font-size:14px;color:#14121A;padding-top:2px;">${escapePartnerEmailHtml(wall.widthFt)} ft &times; ${escapePartnerEmailHtml(wall.heightFt)} ft</div>
                        </td>`;
}

function stallBlockHtml(stall: EnrichedStallAllocation, divider: boolean): string {
  const spec = stall.fabrication;
  const dividerRow = divider
    ? `<tr><td colspan="2" style="padding:11px 0 0 0;font-size:0;line-height:0;"><div style="border-top:1px solid #E4E1D6;height:1px;line-height:1px;font-size:0;">&nbsp;</div></td></tr>`
    : "";
  return `${dividerRow}<tr>
                        <td width="42%" valign="middle" style="padding:0;font-family:Georgia,'Times New Roman',serif;font-size:29px;line-height:1;font-weight:700;color:#E5372B;letter-spacing:0.03em;word-break:break-word;">${escapePartnerEmailHtml(stall.identifier)}</td>
                        <td width="58%" valign="middle" align="right" style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.3;color:#14121A;font-weight:700;text-align:right;">${escapePartnerEmailHtml(spec.dimensionsLabel)}&nbsp;&nbsp;&middot;&nbsp;&nbsp;${escapePartnerEmailHtml(spec.areaLabel)}</td>
                      </tr>
                      <tr>
                        ${wallSpecHtml(spec.backWall, "left")}
                        ${wallSpecHtml(spec.sideWall, "right")}
                      </tr>`;
}

export function buildStallAllocationEmailDraft(
  input: StallAllocationEmailDraft
): { subject: string; html: string; text: string } {
  const greetingName = input.institutionName.trim() || "Partner";
  const fascia = input.fasciaName?.trim();
  const stallRows = input.stalls
    .map((stall, index) => stallBlockHtml(stall, index > 0))
    .join("");
  const fasciaRow =
    fascia && input.stalls.length === 1
      ? `<tr>
                  <td style="padding:0 16px 16px 16px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.35;color:#14121A;">
                    <span style="font-size:12px;color:#6B6775;font-weight:700;">Fascia:</span> ${escapePartnerEmailHtml(fascia)}
                  </td>
                </tr>`
      : fascia && input.stalls.length > 1
        ? `<tr>
                  <td style="padding:0 16px 16px 16px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.35;color:#14121A;">
                    <span style="font-size:12px;color:#6B6775;font-weight:700;">Fascia:</span> ${escapePartnerEmailHtml(fascia)}
                  </td>
                </tr>`
        : "";

  const bodyHtml = `
          <tr>
            <td style="padding:18px 32px 8px 32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#3A3742;">
              <p style="margin:0 0 12px 0;">Dear ${escapePartnerEmailHtml(greetingName)} Team,</p>
              <p style="margin:0 0 12px 0;">We are delighted to confirm your participation in Career Uttsav Bengaluru 2026. Below are your stall allocation details and practical information to help you prepare for the event.</p>
              <p style="margin:0;">We look forward to hosting you and creating a memorable experience for students and parents.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 32px 8px 32px;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.4;font-weight:700;color:#14121A;padding:0 0 10px 0;">Event Details</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="top" width="28" style="width:28px;padding:0 0 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#E5372B;font-weight:700;">&#10003;</td>
                  <td valign="top" style="padding:0 0 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#3A3742;"><strong style="color:#14121A;">Event Dates:</strong> 19 &amp; 20 December 2026</td>
                </tr>
                <tr>
                  <td valign="top" width="28" style="width:28px;padding:0 0 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#E5372B;font-weight:700;">&#10003;</td>
                  <td valign="top" style="padding:0 0 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#3A3742;"><strong style="color:#14121A;">Venue:</strong> Princess Golf, Gate No. 9, Palace Grounds, Bengaluru</td>
                </tr>
                <tr>
                  <td valign="top" width="28" style="width:28px;padding:0 0 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#E5372B;font-weight:700;">&#10003;</td>
                  <td valign="top" style="padding:0 0 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#3A3742;"><strong style="color:#14121A;">Event Timings:</strong> 9:00 AM &ndash; 5:00 PM</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 8px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FBFAF3;border:1px solid #E4E1D6;border-radius:20px;">
                <tr>
                  <td style="padding:16px 16px 8px 16px;font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:1.25;font-weight:700;color:#14121A;">Your Stall Allocation</td>
                </tr>
                <tr>
                  <td style="padding:0 16px 8px 16px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      ${stallRows}
                    </table>
                  </td>
                </tr>
                ${fasciaRow}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 8px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#3A3742;">
              Please refer to the exhibition stall layout to locate your allocated stall and plan your setup accordingly.
            </td>
          </tr>
          ${partnerEmailCta(BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL, "Download Stall Layout").replace("padding:22px", "padding:18px")}
          <tr>
            <td style="padding:14px 32px 8px 32px;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.4;font-weight:700;color:#14121A;padding:0 0 10px 0;">Stall Handover &amp; Event Readiness</div>
              <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#3A3742;">The stalls will be equipped with 1 regular table, 2 chairs, 3 lights and 1 power outlet (15 amps). They will be handed over to you on 18th December around 5 PM for setup and branding arrangements.</p>
              <p style="margin:10px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#3A3742;">The event will run from 9:00 AM to 5:00 PM. We recommend arriving early to allow sufficient time for setup and final preparations before welcoming students and parents.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 8px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border:1px solid #E4E1D6;border-radius:16px;">
                <tr>
                  <td style="padding:16px 18px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#3A3742;">
                    <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.4;font-weight:700;color:#14121A;padding:0 0 8px 0;">Need Additional Support?</div>
                    For fabrication, flex printing, TV, or any custom requirements (charged at actuals), you may connect with <strong style="color:#14121A;">FUEL INDIA &ndash; Mr. Rakesh:</strong> <a href="tel:+917022043091" style="color:#E5372B;font-weight:700;text-decoration:none;">70220 43091</a>.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 32px 8px 32px;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.4;font-weight:700;color:#14121A;padding:0 0 8px 0;">Lunch Passes</div>
              <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#3A3742;">Lunch passes for both days are generated through your partner dashboard. Please log in and enter the details of the team attending, and the QR codes will be generated and shared via WhatsApp with them respectively.</p>
              <p style="margin:10px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#3A3742;"><strong style="color:#14121A;">No hard passes will be issued at the event</strong>, so each member of your team will need their QR code generated from the dashboard before they arrive.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 32px 8px 32px;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.4;font-weight:700;color:#14121A;padding:0 0 8px 0;">We&rsquo;re Here to Help</div>
              <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#3A3742;">Should you require any assistance or clarification regarding your participation, please feel free to reach out to us.</p>
              <p style="margin:10px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#3A3742;">
                Phone / WhatsApp: <a href="tel:+919113064877" style="color:#E5372B;font-weight:700;text-decoration:none;">91130 64877</a><br />
                Email: <a href="mailto:info@careeruttsav.in" style="color:#E5372B;font-weight:700;text-decoration:none;">info@careeruttsav.in</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 16px 32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#3A3742;">
              Thank you for your trust and partnership. We look forward to welcoming you to Career Uttsav Bengaluru 2026 and creating an exceptional experience together.
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 28px 32px;border-top:1px solid #E4E1D6;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#3A3742;">
              <div style="color:#14121A;">Warm regards,</div>
              <div style="padding-top:4px;font-weight:700;color:#14121A;">Neha Choudhary</div>
              <div style="padding-top:2px;color:#3A3742;">Team Career Uttsav</div>
              <div style="padding-top:8px;"><a href="tel:+919113064877" style="color:#E5372B;font-weight:700;text-decoration:none;">91130 64877</a></div>
            </td>
          </tr>`;

  const html = renderPartnerEmailDocument({
    title: STALL_ALLOCATION_EMAIL_SUBJECT,
    heading: "Stall Allocation & Participation Details",
    eyebrow: "Career Uttsav Bengaluru 2026",
    includeLogo: input.includeLogo,
    bodyHtml,
    omitDefaultFooter: true,
  });

  const textLines = [
    `Dear ${greetingName} Team,`,
    "",
    "We are delighted to confirm your participation in Career Uttsav Bengaluru 2026.",
    "",
    "Event Dates: 19 & 20 December 2026",
    "Venue: Princess Golf, Gate No. 9, Palace Grounds, Bengaluru",
    "Event Timings: 9:00 AM – 5:00 PM",
    "",
    "Your stall allocation:",
    ...input.stalls.map(
      (stall) =>
        `${stall.identifier}: ${stall.fabrication.dimensionsLabel} (${stall.fabrication.areaLabel})`
    ),
    "",
    `Stall layout: ${BENGALURU_2026_STALL_LAYOUT_DOWNLOAD_URL}`,
    "",
    "Stall handover: 18th December around 5 PM. Event: 9:00 AM – 5:00 PM.",
    "Fabrication support: FUEL INDIA – Mr. Rakesh: 70220 43091",
    "",
    "Lunch passes: generate QR codes via the partner dashboard before the event.",
    "",
    "Phone / WhatsApp: 91130 64877",
    "Email: info@careeruttsav.in",
    "",
    "Warm regards,",
    "Neha Choudhary",
    "Team Career Uttsav",
    "91130 64877",
  ];
  if (fascia) textLines.splice(4, 0, `Fascia: ${fascia}`);

  return {
    subject: STALL_ALLOCATION_EMAIL_SUBJECT,
    html,
    text: textLines.join("\n"),
  };
}