/**
 * Parses a filled factory-data workbook into typed objects. Every problem is reported as an Arabic message with sheet + row + column;
 * nothing throws for bad cell values (only for an unreadable file), so the caller can show all errors at once.
 */
import ExcelJS from 'exceljs';
import { PLANNING_LIMITS, PlanningSettings } from '../../src/app/domain/planning/planning-settings';
import {
  BomRow, COLOR_CHOICES, CATEGORY_CHOICES, ColumnDef, DAY_PRESETS, EXAMPLE_MARK, FactoryData, HISTORY_COLS, HOURS_PER_DAY_DEF, HistoryRow, MATERIAL_COLS,
  MODEL_COLS, MaterialRow, ModelRow, PLANNING_SETTING_DEFS, ReadIssue, SHEET, STATION_CHOICES, STATION_COLS, SheetKey, StationRow,
  WORKING_DAYS_DEF, BOM_COLS, choiceCode, dayIndex, headerKey, norm, parseNumber, parseYesNo,
} from './common';

export interface ReadResult { data: FactoryData; errors: ReadIssue[]; warnings: ReadIssue[] }

/* ------------------------------------------------------------------ cell helpers */
/** a cell value as a plain string / number / Date / boolean / null */
const plain = (v: ExcelJS.CellValue): string | number | Date | boolean | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object' && !(v instanceof Date)) {
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('result' in v) return plain(v.result as ExcelJS.CellValue);
    if ('text' in v) return String(v.text);
    if ('error' in v) return null;
    return null;
  }
  return v as string | number | Date | boolean;
};
const text = (v: ExcelJS.CellValue): string => {
  const p = plain(v);
  if (p === null) return '';
  if (p instanceof Date) return isoOf(p);
  // terminal control characters (ESC, C0/C1) would let a cell rewrite the dry-run plan the operator approves
  return String(p).replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, '').trim();
};
const isoOf = (d: Date): string => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
const validIso = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? isoOf(t) : null;
};
/** Excel date cell, serial number, `yyyy-mm-dd` or `dd/mm/yyyy` → `yyyy-mm-dd` (null = unreadable) */
export const parseDate = (v: ExcelJS.CellValue): string | null => {
  const p = plain(v);
  if (p instanceof Date) return Number.isNaN(p.getTime()) ? null : isoOf(p);
  if (typeof p === 'number') return p > 20000 && p < 80000 ? isoOf(new Date(Date.UTC(1899, 11, 30) + Math.round(p) * 86_400_000)) : null;
  if (typeof p === 'string') {
    const s = p.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
    if (m) return validIso(+m[1]!, +m[2]!, +m[3]!);
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
    if (m) return validIso(+m[3]!, +m[2]!, +m[1]!);
  }
  return null;
};

const isBlank = (v: ExcelJS.CellValue): boolean => text(v) === '';

/* ------------------------------------------------------------------ table reader */
interface TableCtx {
  sheet: string;
  ws: ExcelJS.Worksheet;
  cols: ColumnDef[];
  colIndex: Record<string, number>;
  errors: ReadIssue[];
}

/** finds each column by its header text; reports missing required columns */
function mapColumns(sheet: string, ws: ExcelJS.Worksheet, cols: ColumnDef[], errors: ReadIssue[]): TableCtx {
  const byHeader = new Map<string, number>();
  const head = ws.getRow(1);
  for (let c = 1; c <= Math.max(ws.columnCount, head.cellCount); c++) {
    const k = headerKey(text(head.getCell(c).value));
    if (k && !byHeader.has(k)) byHeader.set(k, c);
  }
  const colIndex: Record<string, number> = {};
  for (const c of cols) {
    const i = byHeader.get(headerKey(c.header));
    if (i) colIndex[c.id] = i;
    else if (c.required) errors.push({ sheet, row: 1, column: c.header, message: 'العمود غير موجود في السطر الأول. لا تغيّر أسماء الأعمدة.' });
  }
  return { sheet, ws, cols, colIndex, errors };
}

const rowNumbers = (ws: ExcelJS.Worksheet): number[] => Array.from({ length: Math.max(0, ws.rowCount - 1) }, (_, i) => i + 2);

/** iterates the non-empty data rows; `get(id)` returns the raw cell value */
function eachRow(ctx: TableCtx, fn: (r: number, get: (id: string) => ExcelJS.CellValue, fail: (id: string, msg: string) => void) => void): void {
  for (const r of rowNumbers(ctx.ws)) {
    const row = ctx.ws.getRow(r);
    const get = (id: string): ExcelJS.CellValue => (ctx.colIndex[id] ? row.getCell(ctx.colIndex[id]!).value : null);
    if (ctx.cols.every((c) => isBlank(get(c.id)))) continue;
    const fail = (id: string, msg: string): void => {
      const c = ctx.cols.find((x) => x.id === id);
      ctx.errors.push({ sheet: ctx.sheet, row: r, column: c?.header ?? null, message: msg });
    };
    fn(r, get, fail);
  }
}

type Fail = (id: string, msg: string) => void;
const reqText = (get: (id: string) => ExcelJS.CellValue, fail: Fail, id: string): string | null => {
  const t = text(get(id));
  if (!t) { fail(id, 'الخانة فارغة وهي مطلوبة.'); return null; }
  return t;
};
const reqNum = (get: (id: string) => ExcelJS.CellValue, fail: Fail, id: string, min: number, max: number, unit = ''): number | null => {
  const raw = get(id);
  if (isBlank(raw)) { fail(id, 'الخانة فارغة وهي مطلوبة.'); return null; }
  const n = parseNumber(plain(raw));
  if (n === null) { fail(id, `«${text(raw)}» ليست رقماً.`); return null; }
  if (n < min || n > max) { fail(id, `القيمة ${n} خارج المدى المسموح (${min} إلى ${max}${unit}).`); return null; }
  return n;
};
const optNum = (get: (id: string) => ExcelJS.CellValue, fail: Fail, id: string, min: number, max: number, integer = false): number | null => {
  const raw = get(id);
  if (isBlank(raw)) return null;
  const n = parseNumber(plain(raw));
  if (n === null) { fail(id, `«${text(raw)}» ليست رقماً.`); return null; }
  if (n < min || n > max) { fail(id, `القيمة ${n} خارج المدى المسموح (${min} إلى ${max}).`); return null; }
  if (integer && !Number.isInteger(n)) { fail(id, `القيمة ${n} يجب أن تكون رقماً صحيحاً بلا كسور.`); return null; }
  return n;
};
const dupKey = (seen: Map<string, number>, key: string, r: number, fail: Fail, id: string, what: string): boolean => {
  const prev = seen.get(key);
  if (prev) { fail(id, `${what} مكرّر (موجود أيضاً في السطر ${prev}).`); return true; }
  seen.set(key, r);
  return false;
};

/* ------------------------------------------------------------------ sheets */
function readStations(ws: ExcelJS.Worksheet, errors: ReadIssue[]): StationRow[] {
  const ctx = mapColumns(SHEET.stations, ws, STATION_COLS, errors);
  const out: StationRow[] = [];
  const seen = new Map<string, number>();
  eachRow(ctx, (r, get, fail) => {
    const name = reqText(get, fail, 'name');
    const kindRaw = reqText(get, fail, 'kind');
    const kind = kindRaw ? choiceCode(STATION_CHOICES, kindRaw) : null;
    if (kindRaw && !kind) fail('kind', `«${kindRaw}» نوع غير معروف. الأنواع: ${STATION_CHOICES.map((c) => c.ar).join('، ')}.`);
    const dpd = reqNum(get, fail, 'doorsPerDay', 0, 1000, '');
    const activeRaw = reqText(get, fail, 'active');
    const active = activeRaw ? parseYesNo(activeRaw) : null;
    if (activeRaw && active === null) fail('active', `«${activeRaw}» ليست نعم أو لا.`);
    const dup = name ? dupKey(seen, norm(name), r, fail, 'name', 'اسم المحطة') : false;
    if (name && kind && dpd !== null && active !== null && !dup) out.push({ row: r, name, kind, doorsPerDay: dpd, active, example: name.includes(EXAMPLE_MARK) });
  });
  return out;
}

function readModels(ws: ExcelJS.Worksheet, errors: ReadIssue[]): ModelRow[] {
  const ctx = mapColumns(SHEET.models, ws, MODEL_COLS, errors);
  const out: ModelRow[] = [];
  const seen = new Map<string, number>();
  eachRow(ctx, (r, get, fail) => {
    const name = reqText(get, fail, 'name');
    const m = {
      cutting: reqNum(get, fail, 'cutting', 0, 1440), assembly: reqNum(get, fail, 'assembly', 0, 1440),
      finishing: reqNum(get, fail, 'finishing', 0, 1440), packing: reqNum(get, fail, 'packing', 0, 1440),
    };
    const dup = name ? dupKey(seen, norm(name), r, fail, 'name', 'اسم الموديل') : false;
    if (name && !dup && m.cutting !== null && m.assembly !== null && m.finishing !== null && m.packing !== null) {
      out.push({ row: r, name, minutes: { cutting: m.cutting, assembly: m.assembly, finishing: m.finishing, packing: m.packing }, example: name.includes(EXAMPLE_MARK) });
    }
  });
  return out;
}

function readMaterials(ws: ExcelJS.Worksheet, errors: ReadIssue[]): MaterialRow[] {
  const ctx = mapColumns(SHEET.materials, ws, MATERIAL_COLS, errors);
  const out: MaterialRow[] = [];
  const seen = new Map<string, number>();
  eachRow(ctx, (r, get, fail) => {
    const name = reqText(get, fail, 'name');
    const catRaw = reqText(get, fail, 'category');
    let category: string | null = null;
    if (catRaw) {
      category = choiceCode(CATEGORY_CHOICES, catRaw) ?? (/^[a-z][a-z0-9_-]*$/i.test(catRaw) ? catRaw.toLowerCase() : null);
      if (!category) fail('category', `«${catRaw}» فئة غير معروفة. الفئات: ${CATEGORY_CHOICES.map((c) => c.ar).join('، ')}.`);
    }
    const unit = reqText(get, fail, 'unit');
    const min = reqNum(get, fail, 'min', 0, 1e9);
    const supplier = text(get('supplier')) || null;
    const leadDays = optNum(get, fail, 'leadDays', 0, 365, true);
    const materialKey = text(get('materialKey')) || null;
    if (materialKey && !/^[A-Za-z][A-Za-z0-9_]*$/.test(materialKey)) fail('materialKey', `«${materialKey}» يجب أن يكون حروفاً إنجليزية وأرقاماً وشرطة سفلية فقط.`);
    const dup = name ? dupKey(seen, norm(name), r, fail, 'name', 'اسم المادة') : false;
    if (name && category && unit && min !== null && !dup) {
      out.push({ row: r, name, category, unit, min, supplier, leadDays, materialKey, example: name.includes(EXAMPLE_MARK) });
    }
  });
  return out;
}

const colorCode = (raw: string): string | null => choiceCode(COLOR_CHOICES, raw) ?? (/^[a-z][a-z0-9_-]*$/i.test(raw) ? raw.toLowerCase() : null);

function readBom(ws: ExcelJS.Worksheet, errors: ReadIssue[]): BomRow[] {
  const ctx = mapColumns(SHEET.bom, ws, BOM_COLS, errors);
  const out: BomRow[] = [];
  const seen = new Map<string, number>();
  eachRow(ctx, (r, get, fail) => {
    const model = reqText(get, fail, 'model');
    const material = reqText(get, fail, 'material');
    const qty = reqNum(get, fail, 'qty', 0.0001, 1e6);
    const waste = reqNum(get, fail, 'waste', 0, 100, ' %');
    const colorRaw = text(get('color'));
    let color: string | null = null;
    if (colorRaw) {
      color = colorCode(colorRaw);
      if (!color) fail('color', `«${colorRaw}» لون غير معروف. الألوان: ${COLOR_CHOICES.map((c) => c.ar).join('، ')}.`);
    }
    const scRaw = reqText(get, fail, 'scales');
    const scales = scRaw ? parseYesNo(scRaw) : null;
    if (scRaw && scales === null) fail('scales', `«${scRaw}» ليست نعم أو لا.`);
    const dup = model && material ? dupKey(seen, `${norm(model)}|${norm(material)}|${color ?? ''}`, r, fail, 'material', 'نفس المادة بنفس اللون في الموديل') : false;
    if (model && material && qty !== null && waste !== null && scales !== null && !dup && !(colorRaw && !color)) {
      out.push({ row: r, model, material, qty, wastePct: waste, color, scalesWithArea: scales, example: model.includes(EXAMPLE_MARK) || material.includes(EXAMPLE_MARK) });
    }
  });
  return out;
}

function readHistory(ws: ExcelJS.Worksheet, errors: ReadIssue[]): HistoryRow[] {
  const ctx = mapColumns(SHEET.history, ws, HISTORY_COLS, errors);
  const out: HistoryRow[] = [];
  eachRow(ctx, (r, get, fail) => {
    const dateRaw = get('date');
    let date: string | null = null;
    if (isBlank(dateRaw)) fail('date', 'الخانة فارغة وهي مطلوبة.');
    else { date = parseDate(dateRaw); if (!date) fail('date', `«${text(dateRaw)}» ليس تاريخاً صحيحاً (استخدم yyyy-mm-dd).`); }
    const model = reqText(get, fail, 'model');
    const colorRaw = reqText(get, fail, 'color');
    let color: string | null = null;
    if (colorRaw) { color = colorCode(colorRaw); if (!color) fail('color', `«${colorRaw}» لون غير معروف. الألوان: ${COLOR_CHOICES.map((c) => c.ar).join('، ')}.`); }
    const qty = reqNum(get, fail, 'qty', 1, 100000);
    if (qty !== null && !Number.isInteger(qty)) fail('qty', `الكمية ${qty} يجب أن تكون رقماً صحيحاً.`);
    const width = optNum(get, fail, 'width', 20, 500);
    const height = optNum(get, fail, 'height', 20, 500);
    if (isBlank(get('width')) !== isBlank(get('height'))) fail(isBlank(get('width')) ? 'width' : 'height', 'أدخل العرض والارتفاع معاً أو اتركهما فارغين.');
    const queue = optNum(get, fail, 'queue', 0, 100000);
    const wait = optNum(get, fail, 'materialWait', 0, 365);
    const actualRaw = get('actualDate');
    let actualDate: string | null = null;
    if (isBlank(actualRaw)) fail('actualDate', 'الخانة فارغة وهي مطلوبة.');
    else { actualDate = parseDate(actualRaw); if (!actualDate) fail('actualDate', `«${text(actualRaw)}» ليس تاريخاً صحيحاً (استخدم yyyy-mm-dd).`); }
    if (date && actualDate && actualDate < date) fail('actualDate', 'تاريخ التسليم الفعلي قبل تاريخ الطلب.');
    const reason = text(get('delayReason')) || null;
    if (date && actualDate && actualDate >= date && model && color && qty !== null && Number.isInteger(qty)) {
      out.push({
        row: r, date, model, color, qty, widthCm: width, heightCm: height, queue, materialWaitDays: wait, actualDate, delayReason: reason, example: model.includes(EXAMPLE_MARK),
      });
    }
  });
  return out;
}

/* ------------------------------------------------------------------ settings */
const INTEGER_FIELDS = new Set<keyof PlanningSettings>(['setupMinutesPerOrder', 'deliveryDays', 'bigOrderDoors', 'bigOrderDeliveryDays', 'minLeadDays', 'defaultSupplierLeadDays']);

export function parseWorkingDays(raw: string): number[] | null {
  const t = norm(raw);
  const preset = DAY_PRESETS.find((p) => norm(p.ar) === t);
  if (preset) return [...preset.days];
  const parts = raw.split(/[,،;؛/\n+]|\sو\s/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return null;
  const days = new Set<number>();
  for (const p of parts) {
    const i = dayIndex(p);
    if (i < 0) return null;
    days.add(i);
  }
  return [...days].sort((a, b) => a - b);
}

function readSettings(ws: ExcelJS.Worksheet, out: FactoryData, errors: ReadIssue[]): void {
  const sheet = SHEET.settings;
  const byLabel = new Map<string, { id: string; label: string }>();
  for (const d of [...PLANNING_SETTING_DEFS, WORKING_DAYS_DEF, HOURS_PER_DAY_DEF]) byLabel.set(headerKey(d.label), { id: d.id, label: d.label });
  const seen = new Set<string>();
  for (const r of rowNumbers(ws)) {
    const row = ws.getRow(r);
    const labelRaw = text(row.getCell(1).value);
    if (!labelRaw) continue;
    const def = byLabel.get(headerKey(labelRaw));
    if (!def) { errors.push({ sheet, row: r, column: 'الإعداد', message: `«${labelRaw}» إعداد غير معروف. لا تغيّر أسماء الإعدادات.` }); continue; }
    if (seen.has(def.id)) { errors.push({ sheet, row: r, column: 'الإعداد', message: `«${def.label}» مكرّر.` }); continue; }
    seen.add(def.id);
    const raw = row.getCell(2).value;
    if (isBlank(raw)) continue; // blank = leave unchanged
    const col = 'القيمة';
    const fail = (message: string): void => { errors.push({ sheet, row: r, column: col, message }); };
    if (def.id === 'workingDays') {
      const days = parseWorkingDays(text(raw));
      if (!days) fail(`«${text(raw)}» غير مفهوم. اختر من القائمة أو اكتب أسماء الأيام مفصولة بفاصلة (الأحد، الاثنين...).`);
      else out.workingDays = days;
    } else if (def.id === 'hoursPerDay') {
      const n = parseNumber(plain(raw));
      if (n === null) fail(`«${text(raw)}» ليست رقماً.`);
      else if (n < 1 || n > 24) fail(`القيمة ${n} خارج المدى (1 إلى 24).`);
      else out.hoursPerDay = n;
    } else {
      const field = PLANNING_SETTING_DEFS.find((p) => p.id === def.id)!.field;
      const n = parseNumber(plain(raw));
      const [lo, hi] = PLANNING_LIMITS[field];
      if (n === null) fail(`«${text(raw)}» ليست رقماً.`);
      else if (n < lo || n > hi) fail(`القيمة ${n} خارج المدى المسموح (${lo} إلى ${hi}).`);
      else if (INTEGER_FIELDS.has(field) && !Number.isInteger(n)) fail(`القيمة ${n} يجب أن تكون رقماً صحيحاً بلا كسور.`);
      else out.planning[field] = n;
    }
  }
  const p = out.planning;
  if (p.deliveryDays !== undefined && p.bigOrderDeliveryDays !== undefined && p.bigOrderDeliveryDays < p.deliveryDays) {
    errors.push({ sheet, row: null, column: 'أيام توصيل الطلب الكبير', message: 'يجب ألا تقل أيام توصيل الطلب الكبير عن أيام التوصيل العادي.' });
  }
}

/* ------------------------------------------------------------------ entry points */
const SHEET_KEYS = Object.keys(SHEET) as SheetKey[];

export function readFromWorkbook(wb: ExcelJS.Workbook): ReadResult {
  const errors: ReadIssue[] = [];
  const warnings: ReadIssue[] = [];
  const data: FactoryData = { planning: {}, workingDays: null, hoursPerDay: null, stations: [], models: [], materials: [], bom: [], history: [], sheetsPresent: [] };
  const find = (name: string): ExcelJS.Worksheet | undefined => wb.worksheets.find((w) => norm(w.name) === norm(name));

  for (const key of SHEET_KEYS) {
    const ws = find(SHEET[key]);
    if (!ws) continue;
    data.sheetsPresent.push(key);
    switch (key) {
      case 'settings': readSettings(ws, data, errors); break;
      case 'stations': data.stations = readStations(ws, errors); break;
      case 'models': data.models = readModels(ws, errors); break;
      case 'materials': data.materials = readMaterials(ws, errors); break;
      case 'bom': data.bom = readBom(ws, errors); break;
      case 'history': data.history = readHistory(ws, errors); break;
    }
  }
  if (!data.sheetsPresent.length) errors.push({ sheet: '—', row: null, column: null, message: 'لا توجد أي ورقة معروفة في الملف. استخدم القالب الذي ينتجه factory:template.' });

  const example = (sheet: string, rows: { row: number; example: boolean }[]): void => {
    for (const r of rows.filter((x) => x.example)) warnings.push({ sheet, row: r.row, column: null, message: `سطر مثال من القالب (فيه ${EXAMPLE_MARK})، سيُتجاهل. احذفه أو غيّر اسمه.` });
  };
  example(SHEET.stations, data.stations);
  example(SHEET.models, data.models);
  example(SHEET.materials, data.materials);
  example(SHEET.bom, data.bom);
  example(SHEET.history, data.history);
  return { data, errors, warnings };
}

export async function readFactoryWorkbook(path: string): Promise<ReadResult> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.readFile(path);
  } catch (e) {
    return {
      data: { planning: {}, workingDays: null, hoursPerDay: null, stations: [], models: [], materials: [], bom: [], history: [], sheetsPresent: [] },
      errors: [{ sheet: '—', row: null, column: null, message: `تعذّرت قراءة الملف «${path}»: ${(e as Error).message}` }],
      warnings: [],
    };
  }
  return readFromWorkbook(wb);
}
