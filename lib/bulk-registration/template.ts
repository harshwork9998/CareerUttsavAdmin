import ExcelJS from "exceljs";
import JSZip from "jszip";

import type { Event } from "@/types";
import {
  REGISTRATION_BOARD_OPTIONS,
  REGISTRATION_CLASS_OPTIONS,
  REGISTRATION_GENDER_OPTIONS,
  REGISTRATION_STREAM_OPTIONS,
} from "@/lib/registration-validation";
import {
  BULK_INSTRUCTIONS_SHEET,
  BULK_LISTS_SHEET,
  BULK_MAX_ROWS,
  BULK_REGISTRATIONS_SHEET,
  BULK_SEMINAR_MAP_SHEET,
  BULK_STUDENT_COLUMNS,
} from "@/lib/bulk-registration/constants";
import { bulkSeminarColumns } from "@/lib/bulk-registration/columns";

function columnLetter(index: number): string {
  let value = index;
  let letters = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    value = Math.floor((value - 1) / 26);
  }
  return letters;
}

function listValidation(column: number, formula: string, title: string): string {
  const letter = columnLetter(column);
  return `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="${title}" error="Choose a value from the list." sqref="${letter}3:${letter}${BULK_MAX_ROWS + 2}"><formula1>${formula}</formula1></dataValidation>`;
}

async function addValidations(buffer: Buffer, seminarCount: number): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  const workbookXml = await zip.file("xl/workbook.xml")?.async("string");
  const relsXml = await zip.file("xl/_rels/workbook.xml.rels")?.async("string");
  if (!workbookXml || !relsXml) return buffer;

  const sheetMatch = workbookXml.match(
    /<sheet[^>]*name="Registrations"[^>]*r:id="([^"]+)"/
  );
  const relationId = sheetMatch?.[1];
  if (!relationId) return buffer;
  const target = relsXml.match(
    new RegExp(`Id="${relationId}"[^>]*Target="([^"]+)"`)
  )?.[1];
  if (!target) return buffer;
  const sheetPath = `xl/${target.replace(/^\//, "")}`;
  const sheetXml = await zip.file(sheetPath)?.async("string");
  if (!sheetXml || sheetXml.includes("<dataValidations")) return buffer;

  const blocks = [
    listValidation(4, `${BULK_LISTS_SHEET}!$A$1:$A$${REGISTRATION_CLASS_OPTIONS.length}`, "Class"),
    listValidation(5, `${BULK_LISTS_SHEET}!$B$1:$B$${REGISTRATION_STREAM_OPTIONS.length}`, "Stream"),
    listValidation(7, `${BULK_LISTS_SHEET}!$C$1:$C$${REGISTRATION_GENDER_OPTIONS.length}`, "Gender"),
    listValidation(8, `${BULK_LISTS_SHEET}!$D$1:$D$${REGISTRATION_BOARD_OPTIONS.length}`, "Board"),
  ];
  for (let index = 0; index < seminarCount; index += 1) {
    blocks.push(listValidation(10 + index, `${BULK_LISTS_SHEET}!$E$1:$E$2`, "Seminar"));
  }
  const xml = `<dataValidations count="${blocks.length}">${blocks.join("")}</dataValidations>`;
  zip.file(sheetPath, insertDataValidations(sheetXml, xml));
  return Buffer.from(await zip.generateAsync({ type: "nodebuffer" }));
}

/**
 * SpreadsheetML requires dataValidations before page margins and page setup.
 * Appending them at the end of the worksheet makes Excel repair the file.
 */
function insertDataValidations(sheetXml: string, xml: string): string {
  const anchors = [
    "<hyperlinks",
    "<printOptions",
    "<pageMargins",
    "<pageSetup",
    "<headerFooter",
    "<rowBreaks",
    "<colBreaks",
    "<drawing",
    "<legacyDrawing",
    "<tableParts",
    "<extLst",
  ];
  let index = -1;
  for (const anchor of anchors) {
    const found = sheetXml.indexOf(anchor);
    if (found >= 0 && (index < 0 || found < index)) index = found;
  }
  if (index < 0) return sheetXml.replace("</worksheet>", `${xml}</worksheet>`);
  return `${sheetXml.slice(0, index)}${xml}${sheetXml.slice(index)}`;
}

export async function buildBulkRegistrationTemplate(event: Event): Promise<Buffer> {
  const seminars = bulkSeminarColumns(event.seminars ?? []);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Career Uttsav Admin";
  const sheet = workbook.addWorksheet(BULK_REGISTRATIONS_SHEET);
  const lists = workbook.addWorksheet(BULK_LISTS_SHEET);
  const instructions = workbook.addWorksheet(BULK_INSTRUCTIONS_SHEET);
  const map = workbook.addWorksheet(BULK_SEMINAR_MAP_SHEET);
  lists.state = "hidden";
  map.state = "hidden";

  REGISTRATION_CLASS_OPTIONS.forEach((value, index) => {
    lists.getCell(index + 1, 1).value = value;
  });
  REGISTRATION_STREAM_OPTIONS.forEach((value, index) => {
    lists.getCell(index + 1, 2).value = value;
  });
  REGISTRATION_GENDER_OPTIONS.forEach((value, index) => {
    lists.getCell(index + 1, 3).value = value;
  });
  REGISTRATION_BOARD_OPTIONS.forEach((value, index) => {
    lists.getCell(index + 1, 4).value = value;
  });
  lists.getCell(1, 5).value = "Yes";
  lists.getCell(2, 5).value = "No";

  const headers = [
    ...BULK_STUDENT_COLUMNS.map((column) => column.header),
    ...seminars.map((column) => column.header),
  ];
  sheet.addRow(headers);
  sheet.addRow([
    ...BULK_STUDENT_COLUMNS.map((column) => (column.required ? "Mandatory" : "Optional")),
    ...seminars.map(() => "Yes or No"),
  ]);
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(2).font = { italic: true, color: { argb: "FF64748B" } };
  sheet.views = [{ state: "frozen", ySplit: 2 }];
  sheet.getColumn(2).numFmt = "@";
  headers.forEach((header, index) => {
    sheet.getColumn(index + 1).width = Math.min(Math.max(header.length + 2, 16), 42);
  });

  instructions.addRow(["Career Uttsav bulk student registration"]);
  instructions.getRow(1).font = { bold: true, size: 16 };
  const lines = [
    "",
    `Event: ${event.title}`,
    "",
    "Mandatory fields: Student Name, Mobile, School/College, Class, Stream, and at least one seminar.",
    "Optional fields: Email, Gender, Board and City. Leave them blank when you do not have a value. Do not invent an email, gender, board or city.",
    "",
    "Accepted class values: Class 9, Class 10, Class 11 (I PUC), Class 12 (II PUC), Others.",
    "Accepted stream values: Science, Commerce, Arts.",
    "Accepted gender values: Male, Female, Other.",
    "Accepted board values: CBSE, State Board, ICSE, PUC, IB / IGCSE.",
    "",
    "Enter the mobile number as text so Excel does not change it. Ten-digit Indian mobiles are accepted, including +91, 91, a leading 0, spaces and hyphens.",
    "Each seminar column accepts Yes, No or a blank cell. Yes selects that seminar. No and blank do not. Every student needs at least one seminar and no more than three.",
    "Seminar columns can overlap in time. That is allowed.",
    "",
    "A mobile number already registered for this event is rejected. A non-blank email already registered for this event is rejected. If the same mobile or the same non-blank email appears more than once in the file, every copy is rejected. Blank emails are not duplicates.",
    "Do not add, rename or reorder columns. Do not enter event ids, seminar ids, pass ids, dates, statuses or payment details.",
    "",
    "Example: Anita Rao, 9876543210, National Public School, Class 12 (II PUC), Science, anita@example.com, Female, CBSE, Bengaluru, Yes under Engineering Next and blank or No under the other seminars.",
    "Example: Rahul Shah, 9123456780, Delhi Public School, Class 11 (I PUC), Commerce, with Email, Gender, Board and City left blank, and Yes under Commerce & Finance only.",
  ];
  for (const line of lines) instructions.addRow([line]);
  instructions.getColumn(1).width = 120;
  seminars.forEach((seminar, index) => {
    instructions.addRow([`${index + 1}. ${seminar.header} — ${seminar.id} — ${seminar.title}`]);
  });

  map.addRow(["Header", "SeminarId"]);
  for (const seminar of seminars) {
    map.addRow([seminar.header, seminar.id]);
  }

  const raw = Buffer.from(await workbook.xlsx.writeBuffer());
  return addValidations(raw, seminars.length);
}
