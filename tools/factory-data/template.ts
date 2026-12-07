/**
 * Writes tools/factory-data/factory-data-template.xlsx : the workbook the factory technician fills in.
 * RTL sheets, Arabic headers with a comment on each header cell, one example row per sheet, dropdowns where useful.
 *   npm run factory:template
 */
import ExcelJS from 'exceljs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { PLANNING_LIMITS } from '../../src/app/domain/planning/planning-settings';
import {
  BOM_COLS, CATEGORY_CHOICES, COLOR_CHOICES, ColumnDef, DAY_PRESETS, EXAMPLE_MARK, HISTORY_COLS, HOURS_PER_DAY_DEF, MATERIAL_COLS, MODEL_COLS, NO,
  PLANNING_SETTING_DEFS, SETTINGS_HEADERS, SHEET, STATION_CHOICES, STATION_COLS, WORKING_DAYS_DEF, YES,
} from './common';

export const TEMPLATE_PATH = resolve(__dirname, 'factory-data-template.xlsx');
const MAX_ROWS = 500;

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4D36' } };
const EXAMPLE_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF6DC' } };
const FONT = 'IBM Plex Sans Arabic';

const list = (items: string[]): ExcelJS.DataValidation => ({
  type: 'list', allowBlank: true, formulae: [`"${items.join(',')}"`],
  showErrorMessage: true, errorStyle: 'stop', errorTitle: 'قيمة غير صحيحة', error: 'اختر قيمة من القائمة.',
});
const decimal = (min: number, max: number, msg: string): ExcelJS.DataValidation => ({
  type: 'decimal', operator: 'between', allowBlank: true, formulae: [min, max],
  showErrorMessage: true, errorStyle: 'stop', errorTitle: 'رقم غير صحيح', error: msg,
});
const whole = (min: number, max: number, msg: string): ExcelJS.DataValidation => ({
  type: 'whole', operator: 'between', allowBlank: true, formulae: [min, max],
  showErrorMessage: true, errorStyle: 'stop', errorTitle: 'رقم غير صحيح', error: msg,
});

function newSheet(wb: ExcelJS.Workbook, name: string, frozenRows = 1): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: 'frozen', ySplit: frozenRows }] });
  ws.properties.defaultRowHeight = 20;
  return ws;
}

function styleHeader(cell: ExcelJS.Cell, note: string): void {
  cell.font = { name: FONT, bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  cell.fill = HEADER_FILL;
  cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
  cell.note = { texts: [{ text: note, font: { name: FONT, size: 10 } }], margins: { insetmode: 'custom', inset: [0.1, 0.1, 0.1, 0.1] } };
}

/** a table sheet: header row (with notes) + one example row + validations down `MAX_ROWS` rows */
function tableSheet(
  wb: ExcelJS.Workbook, name: string, cols: ColumnDef[], example: (string | number | Date | null)[],
  validations: Record<string, ExcelJS.DataValidation> = {},
): ExcelJS.Worksheet {
  const ws = newSheet(wb, name);
  ws.columns = cols.map((c) => ({ key: c.id, width: c.width }));
  const head = ws.getRow(1);
  head.height = 34;
  cols.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header;
    styleHeader(cell, c.note);
  });
  const row = ws.getRow(2);
  example.forEach((v, i) => {
    const cell = row.getCell(i + 1);
    cell.value = v;
    cell.fill = EXAMPLE_FILL;
    cell.font = { name: FONT, italic: true };
    if (v instanceof Date) cell.numFmt = 'yyyy-mm-dd';
  });
  for (const [id, dv] of Object.entries(validations)) {
    const col = cols.findIndex((c) => c.id === id) + 1;
    for (let r = 2; r <= MAX_ROWS; r++) ws.getCell(r, col).dataValidation = dv;
  }
  for (let r = 3; r <= MAX_ROWS; r++) cols.forEach((c, i) => { if (c.id === 'date' || c.id === 'actualDate') ws.getCell(r, i + 1).numFmt = 'yyyy-mm-dd'; });
  return ws;
}

export async function buildTemplate(): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Rawaq';
  wb.created = new Date();

  /* ---- الإعدادات ---- */
  const st = newSheet(wb, SHEET.settings);
  st.columns = [{ width: 34 }, { width: 22 }, { width: 46 }, { width: 14 }];
  const h = st.getRow(1);
  h.height = 30;
  [SETTINGS_HEADERS.key, SETTINGS_HEADERS.value, SETTINGS_HEADERS.unit, SETTINGS_HEADERS.example].forEach((t, i) => {
    const note = ['اسم الإعداد. لا تغيّره (يُقرأ بالاسم).', 'اكتب القيمة هنا. الفارغ = لا تغيّر القيمة الحالية في النظام.', 'وحدة القياس والمدى المسموح.', 'قيمة مثال فقط (ليست مُدخلة).'][i];
    h.getCell(i + 1).value = t;
    styleHeader(h.getCell(i + 1), note);
  });
  const defs = [...PLANNING_SETTING_DEFS, WORKING_DAYS_DEF, HOURS_PER_DAY_DEF];
  defs.forEach((d, i) => {
    const r = st.getRow(i + 2);
    r.getCell(1).value = d.label;
    r.getCell(1).font = { name: FONT, bold: true };
    r.getCell(1).note = { texts: [{ text: d.note, font: { name: FONT, size: 10 } }] };
    r.getCell(2).fill = EXAMPLE_FILL;
    r.getCell(3).value = d.unit;
    r.getCell(4).value = d.example;
    r.getCell(4).font = { name: FONT, italic: true, color: { argb: 'FF7A7A7A' } };
    const rowNo = i + 2;
    const field = PLANNING_SETTING_DEFS.find((p) => p.id === d.id);
    if (field) {
      const [lo, hi] = PLANNING_LIMITS[field.field];
      st.getCell(rowNo, 2).dataValidation = decimal(lo, hi, `القيمة بين ${lo} و${hi}.`);
    } else if (d.id === 'workingDays') {
      st.getCell(rowNo, 2).dataValidation = { ...list(DAY_PRESETS.map((p) => p.ar)), errorStyle: 'warning', error: 'ليست من الخيارات الجاهزة. يمكنك كتابة الأيام مفصولة بفاصلة (مثال: الأحد، الاثنين).' };
    } else if (d.id === 'hoursPerDay') {
      st.getCell(rowNo, 2).dataValidation = decimal(1, 24, 'الساعات بين 1 و24.');
    }
  });

  /* ---- المحطات ---- */
  tableSheet(wb, SHEET.stations, STATION_COLS, [`تجميع ${EXAMPLE_MARK}`, 'تجميع', 10, YES], {
    kind: list(STATION_CHOICES.map((c) => c.ar)),
    doorsPerDay: decimal(0, 1000, 'عدد الأبواب باليوم رقم موجب.'),
    active: list([YES, NO]),
  });

  /* ---- الموديلات ---- */
  tableSheet(wb, SHEET.models, MODEL_COLS, [`باب PVC سادة ${EXAMPLE_MARK}`, 18, 40, 30, 12], {
    cutting: decimal(0, 1440, 'الدقائق بين 0 و1440.'), assembly: decimal(0, 1440, 'الدقائق بين 0 و1440.'),
    finishing: decimal(0, 1440, 'الدقائق بين 0 و1440.'), packing: decimal(0, 1440, 'الدقائق بين 0 و1440.'),
  });

  /* ---- المواد ---- */
  tableSheet(wb, SHEET.materials, MATERIAL_COLS, [`بروفايل أبيض ${EXAMPLE_MARK}`, 'بروفايل', 'متر', 100, 'مورّد الألمنيوم', 5, null], {
    category: list(CATEGORY_CHOICES.map((c) => c.ar)),
    min: decimal(0, 1e9, 'الحد الأدنى رقم لا يقل عن 0.'),
    leadDays: whole(0, 365, 'مدة التوريد من 0 إلى 365 يوم عمل.'),
  });

  /* ---- BOM ---- */
  tableSheet(wb, SHEET.bom, BOM_COLS, [`باب PVC سادة ${EXAMPLE_MARK}`, `بروفايل أبيض ${EXAMPLE_MARK}`, 11, 5, null, YES], {
    qty: decimal(0.0001, 1e6, 'الكمية رقم أكبر من 0.'),
    waste: decimal(0, 100, 'الهدر بين 0 و100.'),
    color: list(COLOR_CHOICES.map((c) => c.ar)),
    scales: list([YES, NO]),
  });

  /* ---- الطلبات السابقة ---- */
  tableSheet(
    wb, SHEET.history, HISTORY_COLS,
    [new Date(Date.UTC(2026, 0, 5)), `باب PVC سادة ${EXAMPLE_MARK}`, 'أبيض', 10, 90, 210, 20, 0, new Date(Date.UTC(2026, 0, 12)), null],
    {
      color: list(COLOR_CHOICES.map((c) => c.ar)),
      qty: whole(1, 100000, 'الكمية رقم صحيح من 1 فأكثر.'),
      width: decimal(20, 500, 'العرض بالسنتيمتر.'),
      height: decimal(20, 500, 'الارتفاع بالسنتيمتر.'),
      queue: decimal(0, 100000, 'عدد أبواب لا يقل عن 0.'),
      materialWait: decimal(0, 365, 'الأيام من 0 إلى 365.'),
    },
  );
  return wb;
}

async function main(): Promise<void> {
  const wb = await buildTemplate();
  mkdirSync(dirname(TEMPLATE_PATH), { recursive: true });
  await wb.xlsx.writeFile(TEMPLATE_PATH);
  console.log(`تم إنشاء القالب: ${TEMPLATE_PATH}`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(__filename)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
