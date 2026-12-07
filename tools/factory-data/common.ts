/**
 * Shared definitions of the factory-data workbook (sheet names, Arabic headers, notes, lookups) and small text/number helpers.
 * Plain TypeScript, no Angular: used by template.ts, read.ts, import.ts and backtest.ts (run with tsx).
 */
import { DEFAULT_DOOR_COLORS } from '../../src/app/domain/catalog/product';
import { DEFAULT_PLANNING, PLANNING_LIMITS, PlanningSettings } from '../../src/app/domain/planning/planning-settings';

export const SHEET = {
  settings: 'الإعدادات',
  stations: 'المحطات',
  models: 'الموديلات',
  materials: 'المواد',
  bom: 'BOM',
  history: 'الطلبات السابقة',
} as const;
export type SheetKey = keyof typeof SHEET;

/** marker in the name of the sample rows the template ships with; import/backtest skip those rows */
export const EXAMPLE_MARK = '(مثال)';

/* ------------------------------------------------------------------ text helpers */
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const DIACRITICS = /[ً-ٰٟـ]/g;
/** normalised key for matching names typed by humans: no diacritics/tatweel, أإآ→ا, ى→ي, ة→ه, collapsed spaces, lower case */
export const norm = (s: unknown): string =>
  String(s ?? '')
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[‎‏ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** a header matches its column ignoring the parenthesised hints, % signs, punctuation and spacing differences */
export const headerKey = (s: unknown): string =>
  norm(String(s ?? '').replace(/\([^)]*\)/g, '').replace(/[%٪:؟?*«»"']/g, ''))
    .replace(/[()\-_/\\.,،]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const parseNumber = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let t = v.trim();
  if (!t) return null;
  t = t.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/٫/g, '.').replace(/٬/g, '').replace(/,/g, '.').replace(/\s/g, '');
  if (!/^[-+]?\d*\.?\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/* ------------------------------------------------------------------ lookups */
export interface Choice { code: string; ar: string }

export const YES = 'نعم';
export const NO = 'لا';
export const parseYesNo = (v: unknown): boolean | null => {
  const t = norm(v);
  if (['نعم', 'ن', 'yes', 'y', 'true', '1', 'صح'].includes(t)) return true;
  if (['لا', 'ل', 'no', 'n', 'false', '0', 'خطا'].includes(t)) return false;
  return null;
};

export const STATION_CHOICES: Choice[] = [
  { code: 'cutting', ar: 'قص' }, { code: 'assembly', ar: 'تجميع' }, { code: 'finishing', ar: 'تشطيب' }, { code: 'packing', ar: 'تغليف' },
];
/** the stock categories shipped by default (labels from the admin's stock screen); the server may know more (master data) */
export const CATEGORY_CHOICES: Choice[] = [
  { code: 'profile', ar: 'بروفايل' }, { code: 'board', ar: 'ألواح وحشو' }, { code: 'hardware', ar: 'إكسسوارات' },
  { code: 'glass', ar: 'زجاج' }, { code: 'finish', ar: 'تشطيب' }, { code: 'packaging', ar: 'تغليف' },
];
export const COLOR_CHOICES: Choice[] = DEFAULT_DOOR_COLORS.map((c) => ({ code: c.id, ar: c.ar }));

/** day names in JS getDay() order (0 = Sunday) */
export const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
export const DAY_PRESETS: { ar: string; days: number[] }[] = [
  { ar: 'الأحد - الخميس', days: [0, 1, 2, 3, 4] },
  { ar: 'السبت - الخميس', days: [0, 1, 2, 3, 4, 6] },
  { ar: 'الأحد - الجمعة', days: [0, 1, 2, 3, 4, 5] },
  { ar: 'كل أيام الأسبوع', days: [0, 1, 2, 3, 4, 5, 6] },
];
export const dayIndex = (t: string): number => {
  const k = norm(t);
  const i = DAY_NAMES.findIndex((d) => norm(d) === k);
  if (i >= 0) return i;
  if (k === norm('الاتنين') || k === norm('الإثنين')) return 1;
  if (/^[0-6]$/.test(k)) return Number(k);
  return -1;
};

export const choiceCode = (choices: Choice[], v: unknown): string | null => {
  const k = norm(v);
  if (!k) return null;
  const hit = choices.find((c) => norm(c.ar) === k || c.code === k);
  return hit ? hit.code : null;
};
export const choiceLabel = (choices: Choice[], code: string): string => choices.find((c) => c.code === code)?.ar ?? code;

/* ------------------------------------------------------------------ sheet layouts */
export interface ColumnDef {
  id: string;
  header: string;
  /** short Arabic note (cell comment) explaining the column and its unit */
  note: string;
  required: boolean;
  width: number;
}

export const STATION_COLS: ColumnDef[] = [
  { id: 'name', header: 'اسم المحطة', note: 'اسم المحطة كما هو في النظام (يُطابَق بالاسم). مثال: قص، تجميع.', required: true, width: 26 },
  { id: 'kind', header: 'النوع', note: 'نوع المحطة: قص / تجميع / تشطيب / تغليف (اختر من القائمة).', required: true, width: 14 },
  { id: 'doorsPerDay', header: 'عدد الأبواب باليوم', note: 'الطاقة الفعلية للمحطة: كم باب تنجز في يوم الدوام الواحد (وحدة: باب/يوم).', required: true, width: 20 },
  { id: 'active', header: 'فعّالة', note: 'نعم = المحطة تعمل وتُحسب في الطاقة، لا = متوقفة (اختر نعم/لا).', required: true, width: 10 },
];
export const MODEL_COLS: ColumnDef[] = [
  { id: 'name', header: 'اسم الموديل', note: 'اسم الموديل كما هو في الكتالوج بالضبط (يُطابَق بالاسم).', required: true, width: 30 },
  { id: 'cutting', header: 'دقائق القص', note: 'دقائق العمل اليدوي في القص للباب الواحد (وحدة: دقيقة/باب).', required: true, width: 14 },
  { id: 'assembly', header: 'التجميع', note: 'دقائق التجميع للباب الواحد (وحدة: دقيقة/باب).', required: true, width: 12 },
  { id: 'finishing', header: 'التشطيب', note: 'دقائق التشطيب للباب الواحد (وحدة: دقيقة/باب).', required: true, width: 12 },
  { id: 'packing', header: 'التغليف', note: 'دقائق التغليف للباب الواحد (وحدة: دقيقة/باب).', required: true, width: 12 },
];
export const MATERIAL_COLS: ColumnDef[] = [
  { id: 'name', header: 'اسم المادة', note: 'اسم المادة كما في المخزون (يُطابَق بالاسم؛ المادة غير الموجودة تُنشأ برصيد 0).', required: true, width: 30 },
  { id: 'category', header: 'الفئة', note: 'فئة المادة: بروفايل / ألواح وحشو / إكسسوارات / زجاج / تشطيب / تغليف.', required: true, width: 16 },
  { id: 'unit', header: 'الوحدة', note: 'وحدة القياس: متر، قطعة، لوح، كغ ...', required: true, width: 12 },
  { id: 'min', header: 'الحد الأدنى', note: 'مستوى إعادة الطلب: عند هذا الرصيد أو أقل تظهر المادة منخفضة (بوحدة المادة).', required: true, width: 14 },
  { id: 'supplier', header: 'المورد', note: 'اسم المورد (اختياري). الفارغ = لا تغيير.', required: false, width: 22 },
  { id: 'leadDays', header: 'مدة التوريد (أيام عمل)', note: 'أيام العمل من الطلب حتى وصول المادة (0 إلى 365). الفارغ = لا تغيير (وللمادة الجديدة: الافتراضي من الإعدادات).', required: false, width: 20 },
  { id: 'materialKey', header: 'مفتاح المادة (اختياري)', note: 'مفتاح داخلي للمحرك (مثل hinges). اتركه فارغاً إلا إذا طُلب منك.', required: false, width: 20 },
];
export const BOM_COLS: ColumnDef[] = [
  { id: 'model', header: 'اسم الموديل', note: 'الموديل الذي ينتمي له السطر (كما في الكتالوج). كل سطر = مادة واحدة في الموديل.', required: true, width: 30 },
  { id: 'material', header: 'اسم المادة', note: 'المادة المستهلكة (من ورقة المواد أو الموجودة في المخزون).', required: true, width: 30 },
  { id: 'qty', header: 'الكمية للباب', note: 'كمية المادة للباب الواحد بالمقاس المرجعي، بوحدة المادة.', required: true, width: 14 },
  { id: 'waste', header: 'نسبة الهدر %', note: 'نسبة الهدر المتوقعة من الكمية، من 0 إلى 100 (وحدة: %).', required: true, width: 14 },
  { id: 'color', header: 'اللون (فارغ = كل الألوان)', note: 'إذا كان السطر للون معيّن فقط (مثل فيلم الجوزي) اختر اللون. الفارغ = كل الألوان.', required: false, width: 24 },
  { id: 'scales', header: 'يكبر مع المقاس (نعم/لا)', note: 'نعم = الكمية تزيد مع مساحة الباب (بروفايل، ألواح، فيلم)، لا = قطعة ثابتة (مفصلات، قفل).', required: true, width: 22 },
];
export const HISTORY_COLS: ColumnDef[] = [
  { id: 'date', header: 'تاريخ الطلب', note: 'تاريخ تثبيت الطلب (تاريخ إكسل أو yyyy-mm-dd).', required: true, width: 14 },
  { id: 'model', header: 'اسم الموديل', note: 'اسم الموديل كما في الكتالوج.', required: true, width: 30 },
  { id: 'color', header: 'اللون', note: 'لون الطلب (اختر من القائمة).', required: true, width: 14 },
  { id: 'qty', header: 'الكمية', note: 'عدد الأبواب في الطلب (وحدة: باب).', required: true, width: 10 },
  { id: 'width', header: 'العرض سم', note: 'عرض الباب بالسنتيمتر (اختياري). مع الارتفاع يحدد مضاعف المساحة.', required: false, width: 12 },
  { id: 'height', header: 'الارتفاع سم', note: 'ارتفاع الباب بالسنتيمتر (اختياري).', required: false, width: 12 },
  { id: 'queue', header: 'أبواب بالدور وقتها (اختياري)', note: 'عدد الأبواب التي كانت قيد التصنيع قبل هذا الطلب يوم الطلب. الفارغ = 0.', required: false, width: 26 },
  { id: 'materialWait', header: 'أيام انتظار المواد (اختياري)', note: 'أيام العمل التي انتظرها الطلب بسبب نقص مواد. الفارغ = المواد كانت متوفرة.', required: false, width: 26 },
  { id: 'actualDate', header: 'تاريخ التسليم الفعلي', note: 'التاريخ الذي سُلّم فيه الطلب فعلياً للزبون.', required: true, width: 18 },
  { id: 'delayReason', header: 'سبب التأخير', note: 'سبب التأخير إن وُجد (نص حر، اختياري) ويظهر في أسوأ الحالات.', required: false, width: 28 },
];
export const SHEET_COLS: Record<Exclude<SheetKey, 'settings'>, ColumnDef[]> = {
  stations: STATION_COLS, models: MODEL_COLS, materials: MATERIAL_COLS, bom: BOM_COLS, history: HISTORY_COLS,
};

/** the settings sheet: one row per setting, value in column B (blank = leave unchanged) */
export interface SettingDef { id: string; label: string; note: string; unit: string; example: string }
const P = PLANNING_LIMITS;
const range = (k: keyof PlanningSettings): string => `${P[k][0]} إلى ${P[k][1]}`;
export const PLANNING_SETTING_DEFS: (SettingDef & { field: keyof PlanningSettings })[] = [
  { field: 'efficiencyPct', id: 'efficiencyPct', label: 'كفاءة الإنتاج %', unit: `% (${range('efficiencyPct')})`, example: String(DEFAULT_PLANNING.efficiencyPct), note: 'الإنتاج الفعلي كنسبة من الطاقة الاسمية للمحطات. 100 = كل شيء يسير على الورق.' },
  { field: 'setupMinutesPerOrder', id: 'setupMinutesPerOrder', label: 'دقائق التجهيز لكل طلب', unit: `دقيقة (${range('setupMinutesPerOrder')})`, example: String(DEFAULT_PLANNING.setupMinutesPerOrder), note: 'الوقت الضائع لتجهيز الآلات وتبديل المقاس عند كل طلب.' },
  { field: 'waitHours', id: 'waitHours', label: 'ساعات الانتظار بين المراحل', unit: `ساعة (${range('waitHours')})`, example: String(DEFAULT_PLANNING.waitHours), note: 'انتظار الطلب بين المراحل (تجفيف، تثبيت...) بالساعات.' },
  { field: 'reworkPct', id: 'reworkPct', label: 'نسبة إعادة التصنيع %', unit: `% (${range('reworkPct')})`, example: '3', note: 'نسبة الأبواب التي تُعاد صناعتها بسبب عيب.' },
  { field: 'deliveryDays', id: 'deliveryDays', label: 'أيام التوصيل', unit: `يوم عمل (${range('deliveryDays')})`, example: String(DEFAULT_PLANNING.deliveryDays), note: 'مدة التوصيل للطلب العادي بأيام العمل.' },
  { field: 'bigOrderDoors', id: 'bigOrderDoors', label: 'حد الطلب الكبير (أبواب)', unit: `باب (${range('bigOrderDoors')})`, example: String(DEFAULT_PLANNING.bigOrderDoors), note: 'الطلب الذي أبوابه أكثر من هذا الرقم يُعدّ طلباً كبيراً.' },
  { field: 'bigOrderDeliveryDays', id: 'bigOrderDeliveryDays', label: 'أيام توصيل الطلب الكبير', unit: `يوم عمل (${range('bigOrderDeliveryDays')}، لا تقل عن أيام التوصيل)`, example: String(DEFAULT_PLANNING.bigOrderDeliveryDays), note: 'مدة التوصيل للطلب الكبير بأيام العمل.' },
  { field: 'minLeadDays', id: 'minLeadDays', label: 'أقل مدة تسليم (أيام)', unit: `يوم عمل (${range('minLeadDays')})`, example: String(DEFAULT_PLANNING.minLeadDays), note: 'لا يعطي النظام موعداً أقصر من هذه المدة مهما كان الطلب صغيراً.' },
  { field: 'defaultSupplierLeadDays', id: 'defaultSupplierLeadDays', label: 'مدة التوريد الافتراضية (أيام)', unit: `يوم عمل (${range('defaultSupplierLeadDays')})`, example: String(DEFAULT_PLANNING.defaultSupplierLeadDays), note: 'مدة توريد أي مادة ليس لها مدة خاصة بها في ورقة المواد.' },
];
export const WORKING_DAYS_DEF: SettingDef = {
  id: 'workingDays', label: 'أيام الدوام', unit: 'اختر من القائمة أو اكتب الأيام مفصولة بفاصلة',
  example: 'الأحد - الخميس', note: 'أيام الأسبوع التي يعمل فيها المصنع. اختر خياراً جاهزاً أو اكتب الأيام مثل: الأحد، الاثنين، الثلاثاء.',
};
export const HOURS_PER_DAY_DEF: SettingDef = {
  id: 'hoursPerDay', label: 'ساعات الدوام', unit: 'ساعة في اليوم (1 إلى 24)', example: '8', note: 'ساعات التشغيل الفعلية في يوم الدوام الواحد.',
};
export const SETTINGS_HEADERS = { key: 'الإعداد', value: 'القيمة', unit: 'الوحدة والمدى', example: 'مثال' };

/* ------------------------------------------------------------------ typed workbook content */
export interface RowRef { row: number }
export interface StationRow extends RowRef { name: string; kind: string; doorsPerDay: number; active: boolean; example: boolean }
export interface ModelRow extends RowRef { name: string; minutes: { cutting: number; assembly: number; finishing: number; packing: number }; example: boolean }
export interface MaterialRow extends RowRef { name: string; category: string; unit: string; min: number; supplier: string | null; leadDays: number | null; materialKey: string | null; example: boolean }
export interface BomRow extends RowRef { model: string; material: string; qty: number; wastePct: number; color: string | null; scalesWithArea: boolean; example: boolean }
export interface HistoryRow extends RowRef {
  date: string; model: string; color: string; qty: number; widthCm: number | null; heightCm: number | null;
  queue: number | null; materialWaitDays: number | null; actualDate: string; delayReason: string | null; example: boolean;
}
export interface FactoryData {
  /** only the fields the technician filled in */
  planning: Partial<PlanningSettings>;
  workingDays: number[] | null;
  hoursPerDay: number | null;
  stations: StationRow[];
  models: ModelRow[];
  materials: MaterialRow[];
  bom: BomRow[];
  history: HistoryRow[];
  /** sheets that exist in the workbook */
  sheetsPresent: SheetKey[];
}
export interface ReadIssue { sheet: string; row: number | null; column: string | null; message: string }
export const formatIssue = (i: ReadIssue): string =>
  `الورقة «${i.sheet}»${i.row ? ` — السطر ${i.row}` : ''}${i.column ? ` — العمود «${i.column}»` : ''}: ${i.message}`;
