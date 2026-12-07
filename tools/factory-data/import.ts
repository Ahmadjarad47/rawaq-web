/**
 * Pushes a filled factory-data workbook into the Rawaq API.
 *   RAWAQ_EMAIL=... RAWAQ_PASSWORD=... npm run factory:import -- <file.xlsx> [--dry-run] [--api <base>] [--create-stations]
 *
 * Order: validate the whole file (stop on any error) -> read the live data -> build a plan (create / update / unchanged / error per sheet)
 * -> with --dry-run print the plan and stop; otherwise write: settings, stations, stock items, BOMs. Every PUT carries `If-Match` from the
 * entity's `version` (first write of a BOM has none: the server answers 201). Matching is by normalised name.
 */
import { resolve } from 'node:path';
import { PlanningSettings, DEFAULT_PLANNING } from '../../src/app/domain/planning/planning-settings';
import { planningFromDto, PlanningDto } from '../../src/app/data/http/masterdata.mapper';
import { Api, ApiError, DEFAULT_API, parseArgs } from './api';
import { FactoryData, ReadIssue, SHEET, SheetKey, choiceLabel, formatIssue, norm, CATEGORY_CHOICES, DAY_NAMES, STATION_CHOICES, COLOR_CHOICES } from './common';
import { readFactoryWorkbook } from './read';

/* ------------------------------------------------------------------ wire shapes (same as the web's mappers) */
interface SettingsDto { production?: { workingDays: number[]; hoursPerDay: number }; planning?: PlanningDto | null; version?: number | string }
interface StationDto { id: string; name: string; nameEn?: string | null; kind: string; doorsPerDay: number | string; active: boolean; sortOrder: number; version: number | string }
interface StockDto { id: string; name: string; category: string; unit: string; qty: number | string; minQty: number | string; cost: number | string; active: boolean; supplier?: string | null; materialKey?: string | null; leadDays?: number | string | null; version: number | string }
interface ProductDto { id: string; name: string; nameEn: string; colors: string[]; active: boolean }
interface BomLineDto { itemId: string; qtyPerDoor: number | string; wastePct: number | string; color?: string | null; scalesWithArea?: boolean }
interface BomMinutes { cutting: number | string; assembly: number | string; finishing: number | string; packing: number | string }
interface BomDto { productId: string; lines?: BomLineDto[] | null; processMinutes: BomMinutes; version: number | string }
interface LookupDto { code: string; active: boolean }

type Status = 'create' | 'update' | 'unchanged' | 'error';
interface Action { sheet: SheetKey; name: string; status: Status; detail: string; run?: () => Promise<void> }

const num = (v: unknown): number => Number(v ?? 0) || 0;
const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
const errMsg = (e: unknown): string => (e instanceof ApiError ? e.describe() : (e as Error).message);
const planningLabels: Record<keyof PlanningSettings, string> = {
  efficiencyPct: 'كفاءة الإنتاج', setupMinutesPerOrder: 'دقائق التجهيز', waitHours: 'ساعات الانتظار', reworkPct: 'إعادة التصنيع', deliveryDays: 'أيام التوصيل',
  bigOrderDoors: 'حد الطلب الكبير', bigOrderDeliveryDays: 'توصيل الطلب الكبير', minLeadDays: 'أقل مدة تسليم', defaultSupplierLeadDays: 'التوريد الافتراضي',
};
const dayList = (d: number[]): string => d.map((x) => DAY_NAMES[x]).join('، ');
const index = <T>(items: T[], name: (t: T) => string): Map<string, T[]> => {
  const m = new Map<string, T[]>();
  for (const it of items) { const k = norm(name(it)); m.set(k, [...(m.get(k) ?? []), it]); }
  return m;
};

interface Live {
  settings: SettingsDto;
  settingsVersion: string | null;
  stations: StationDto[];
  stock: StockDto[];
  products: ProductDto[];
  boms: BomDto[] | null;
  categories: Set<string> | null;
}

async function loadLive(api: Api, needBoms: boolean): Promise<Live> {
  const s = await api.request<SettingsDto>('GET', '/settings');
  const stations = (await api.get<StationDto[]>('/stations')) ?? [];
  const stock = await api.all<StockDto>('/stock', { sort: 'name' });
  const products = await api.all<ProductDto>('/products');
  let boms: BomDto[] | null = null;
  if (needBoms) {
    try { boms = await api.get<BomDto[]>('/boms', { include: 'lines' }); } catch (e) { if (!(e instanceof ApiError && e.status === 403)) throw e; }
  }
  let categories: Set<string> | null = null;
  try { categories = new Set((await api.get<LookupDto[]>('/lookups', { kind: 'stock-category' })).filter((l) => l.active).map((l) => l.code)); } catch { categories = null; }
  return { settings: s.body, settingsVersion: s.etag ?? (s.body.version !== undefined ? String(s.body.version) : null), stations, stock, products, boms, categories };
}

/* ------------------------------------------------------------------ planning */
interface Plan { actions: Action[]; issues: ReadIssue[]; notes: string[] }

function buildPlan(api: Api, d: FactoryData, live: Live, opts: { createStations: boolean }): Plan {
  const actions: Action[] = [];
  const issues: ReadIssue[] = [];
  const notes: string[] = [];
  const fail = (sheet: string, row: number | null, column: string | null, message: string): void => { issues.push({ sheet, row, column, message }); };

  /* ---- settings (If-Match: the settings document has ONE version shared by every section) ---- */
  let setVersion = live.settingsVersion;
  const refreshSettingsVersion = async (r: { etag: string | null; body: SettingsDto }): Promise<void> => {
    setVersion = r.etag ?? (r.body && r.body.version !== undefined ? String(r.body.version) : null);
    if (setVersion === null) setVersion = (await api.request<SettingsDto>('GET', '/settings')).etag;
  };
  const curPlanning = live.settings.planning ? planningFromDto(live.settings.planning) : { ...DEFAULT_PLANNING };
  const nextPlanning: PlanningSettings = { ...curPlanning, ...d.planning };
  const planChanges = (Object.keys(nextPlanning) as (keyof PlanningSettings)[]).filter((k) => !same(nextPlanning[k], curPlanning[k]));
  if (Object.keys(d.planning).length) {
    if (nextPlanning.bigOrderDeliveryDays < nextPlanning.deliveryDays) fail(SHEET.settings, null, 'أيام توصيل الطلب الكبير', 'يجب ألا تقل عن أيام التوصيل العادي (بعد دمجها مع القيم الحالية في النظام).');
    actions.push({
      sheet: 'settings', name: 'قواعد التخطيط', status: planChanges.length ? 'update' : 'unchanged',
      detail: planChanges.map((k) => `${planningLabels[k]}: ${curPlanning[k]} ← ${nextPlanning[k]}`).join('؛ '),
      run: planChanges.length ? async () => {
        const r = await api.request<SettingsDto>('PUT', '/settings/planning', { body: { ...nextPlanning }, ifMatch: setVersion });
        await refreshSettingsVersion(r);
      } : undefined,
    });
  }
  if (d.workingDays || d.hoursPerDay !== null) {
    const cur = live.settings.production ?? { workingDays: [0, 1, 2, 3, 4], hoursPerDay: 8 };
    const days = d.workingDays ?? cur.workingDays;
    const hours = d.hoursPerDay ?? cur.hoursPerDay;
    const curDays = [...cur.workingDays].sort((a, b) => a - b);
    const ch: string[] = [];
    if (curDays.join() !== days.join()) ch.push(`أيام الدوام: ${dayList(curDays)} ← ${dayList(days)}`);
    if (!same(num(cur.hoursPerDay), hours)) ch.push(`ساعات الدوام: ${cur.hoursPerDay} ← ${hours}`);
    actions.push({
      sheet: 'settings', name: 'أيام وساعات الدوام', status: ch.length ? 'update' : 'unchanged', detail: ch.join('؛ '),
      run: ch.length ? async () => {
        const r = await api.request<SettingsDto>('PUT', '/settings/production', { body: { workingDays: days, hoursPerDay: hours }, ifMatch: setVersion });
        await refreshSettingsVersion(r);
      } : undefined,
    });
  }

  /* ---- stations ---- */
  const stByName = index(live.stations, (s) => s.name);
  for (const r of d.stations.filter((s) => !s.example)) {
    const hits = stByName.get(norm(r.name)) ?? [];
    if (hits.length > 1) { fail(SHEET.stations, r.row, 'اسم المحطة', `«${r.name}» يطابق ${hits.length} محطات في النظام.`); continue; }
    const ex = hits[0];
    if (!ex) {
      if (!opts.createStations) { fail(SHEET.stations, r.row, 'اسم المحطة', `المحطة «${r.name}» غير موجودة في النظام (تحقق من الاسم، أو استخدم --create-stations لإنشائها).`); continue; }
      actions.push({
        sheet: 'stations', name: r.name, status: 'create', detail: `${choiceLabel(STATION_CHOICES, r.kind)}، ${r.doorsPerDay} باب/يوم`,
        run: async () => { await api.request('POST', '/stations', { body: { name: r.name, nameEn: null, kind: r.kind, doorsPerDay: r.doorsPerDay, active: r.active } }); },
      });
      continue;
    }
    const ch: string[] = [];
    if (ex.kind !== r.kind) ch.push(`النوع: ${choiceLabel(STATION_CHOICES, ex.kind)} ← ${choiceLabel(STATION_CHOICES, r.kind)}`);
    if (!same(num(ex.doorsPerDay), r.doorsPerDay)) ch.push(`الأبواب/يوم: ${num(ex.doorsPerDay)} ← ${r.doorsPerDay}`);
    if (ex.active !== r.active) ch.push(`فعّالة: ${ex.active ? 'نعم' : 'لا'} ← ${r.active ? 'نعم' : 'لا'}`);
    actions.push({
      sheet: 'stations', name: r.name, status: ch.length ? 'update' : 'unchanged', detail: ch.join('؛ '),
      run: ch.length ? async () => {
        await api.request('PUT', `/stations/${encodeURIComponent(ex.id)}`, {
          body: { name: ex.name, nameEn: ex.nameEn ?? null, kind: r.kind, doorsPerDay: r.doorsPerDay, active: r.active, sortOrder: ex.sortOrder }, ifMatch: String(ex.version),
        });
      } : undefined,
    });
  }

  /* ---- stock items ---- */
  const idByName = new Map<string, string>(); // normalised name -> id ('' until a new item is created)
  const stockByName = index(live.stock, (s) => s.name);
  for (const [k, v] of stockByName) if (v.length === 1) idByName.set(k, v[0]!.id);
  const ambiguousStock = new Set([...stockByName].filter(([, v]) => v.length > 1).map(([k]) => k));
  for (const r of d.materials.filter((m) => !m.example)) {
    const k = norm(r.name);
    if (ambiguousStock.has(k)) { fail(SHEET.materials, r.row, 'اسم المادة', `«${r.name}» يطابق أكثر من مادة في المخزون.`); continue; }
    if (live.categories && !live.categories.has(r.category) && !stockByName.has(k)) {
      fail(SHEET.materials, r.row, 'الفئة', `الفئة «${choiceLabel(CATEGORY_CHOICES, r.category)}» غير معرّفة في النظام. المتاح: ${[...live.categories].map((c) => choiceLabel(CATEGORY_CHOICES, c)).join('، ')}.`);
      continue;
    }
    const ex = stockByName.get(k)?.[0];
    if (!ex) {
      idByName.set(k, '');
      actions.push({
        sheet: 'materials', name: r.name, status: 'create',
        detail: `${choiceLabel(CATEGORY_CHOICES, r.category)}، ${r.unit}، حد أدنى ${r.min}${r.leadDays !== null ? `، توريد ${r.leadDays} يوم` : ''}، رصيد 0`,
        run: async () => {
          const res = await api.request<StockDto>('POST', '/stock', {
            body: { name: r.name, category: r.category, unit: r.unit, minQty: r.min, cost: 0, supplier: r.supplier, materialKey: r.materialKey, leadDays: r.leadDays, active: true },
          });
          idByName.set(k, res.body.id);
        },
      });
      continue;
    }
    const ch: string[] = [];
    const body = {
      name: ex.name, category: ex.category, unit: ex.unit, minQty: num(ex.minQty), cost: num(ex.cost), supplier: ex.supplier ?? null,
      materialKey: ex.materialKey ?? null, leadDays: ex.leadDays === null || ex.leadDays === undefined || ex.leadDays === '' ? null : num(ex.leadDays), active: ex.active,
    };
    if (!same(body.minQty, r.min)) { ch.push(`الحد الأدنى: ${body.minQty} ← ${r.min}`); body.minQty = r.min; }
    if (r.supplier !== null && r.supplier !== (ex.supplier ?? '')) { ch.push(`المورد: ${ex.supplier || '-'} ← ${r.supplier}`); body.supplier = r.supplier; }
    if (r.leadDays !== null && r.leadDays !== body.leadDays) { ch.push(`مدة التوريد: ${body.leadDays ?? '-'} ← ${r.leadDays}`); body.leadDays = r.leadDays; }
    if (r.materialKey !== null && !ex.materialKey) { ch.push(`مفتاح المادة: - ← ${r.materialKey}`); body.materialKey = r.materialKey; }
    else if (r.materialKey !== null && r.materialKey !== ex.materialKey) notes.push(`«${r.name}»: مفتاح المادة الحالي «${ex.materialKey}» لن يتغيّر إلى «${r.materialKey}».`);
    if (r.category !== ex.category) notes.push(`«${r.name}»: الفئة والوحدة لا تُعدَّل من هذه الأداة (الحالية: ${choiceLabel(CATEGORY_CHOICES, ex.category)}).`);
    actions.push({
      sheet: 'materials', name: r.name, status: ch.length ? 'update' : 'unchanged', detail: ch.join('؛ '),
      run: ch.length ? async () => { await api.request('PUT', `/stock/${encodeURIComponent(ex.id)}`, { body, ifMatch: String(ex.version) }); } : undefined,
    });
  }

  /* ---- models (process minutes) + BOM lines ---- */
  const prodByName = new Map<string, ProductDto[]>();
  for (const p of live.products) for (const key of new Set([norm(p.name), norm(p.nameEn)])) if (key) prodByName.set(key, [...(prodByName.get(key) ?? []), p]);
  const resolveProduct = (name: string, sheet: string, row: number, col: string): ProductDto | null => {
    const hits = prodByName.get(norm(name)) ?? [];
    if (!hits.length) { fail(sheet, row, col, `الموديل «${name}» غير موجود في الكتالوج.`); return null; }
    if (hits.length > 1) { fail(sheet, row, col, `«${name}» يطابق ${hits.length} موديلات.`); return null; }
    return hits[0]!;
  };

  interface Draft { product: ProductDto; minutes?: { cutting: number; assembly: number; finishing: number; packing: number }; bom: typeof d.bom; row: number }
  const drafts = new Map<string, Draft>();
  for (const m of d.models.filter((x) => !x.example)) {
    const p = resolveProduct(m.name, SHEET.models, m.row, 'اسم الموديل');
    if (p) drafts.set(p.id, { product: p, minutes: m.minutes, bom: [], row: m.row });
  }
  for (const b of d.bom.filter((x) => !x.example)) {
    const p = resolveProduct(b.model, SHEET.bom, b.row, 'اسم الموديل');
    if (!p) continue;
    const dr = drafts.get(p.id) ?? { product: p, bom: [], row: b.row };
    dr.bom.push(b);
    drafts.set(p.id, dr);
    if (b.color && !p.colors.includes(b.color)) fail(SHEET.bom, b.row, 'اللون (فارغ = كل الألوان)', `اللون «${choiceLabel(COLOR_CHOICES, b.color)}» ليس من ألوان الموديل «${p.name}» (${p.colors.map((c) => choiceLabel(COLOR_CHOICES, c)).join('، ')}).`);
    const mk = norm(b.material);
    if (ambiguousStock.has(mk)) fail(SHEET.bom, b.row, 'اسم المادة', `«${b.material}» يطابق أكثر من مادة في المخزون.`);
    else if (!idByName.has(mk)) fail(SHEET.bom, b.row, 'اسم المادة', `المادة «${b.material}» غير موجودة في المخزون ولا في ورقة المواد.`);
  }
  if (d.bom.some((x) => !x.example) && live.boms === null) fail(SHEET.bom, null, null, 'ليس لديك صلاحية قراءة الـ BOM (bom.view) على هذا الحساب.');

  const bomByProduct = new Map((live.boms ?? []).map((b) => [b.productId, b]));
  const lineKey = (itemId: string, color: string | null): string => `${itemId}|${color ?? ''}`;
  for (const dr of drafts.values()) {
    const ex = bomByProduct.get(dr.product.id);
    const exMinutes = ex ? { cutting: num(ex.processMinutes.cutting), assembly: num(ex.processMinutes.assembly), finishing: num(ex.processMinutes.finishing), packing: num(ex.processMinutes.packing) } : null;
    const minutes = dr.minutes ?? exMinutes ?? { cutting: 0, assembly: 0, finishing: 0, packing: 0 };
    const exLines = (ex?.lines ?? []).map((l) => ({ itemId: l.itemId, qtyPerDoor: num(l.qtyPerDoor), wastePct: num(l.wastePct), color: l.color ?? null, scalesWithArea: !!l.scalesWithArea }));
    const label = dr.product.name;
    if (!dr.bom.length && !exLines.length) { fail(SHEET.models, dr.row, 'اسم الموديل', `الموديل «${label}» ليس له BOM بعد؛ أضف أسطر المواد في ورقة BOM.`); continue; }
    const newLines = dr.bom.length
      ? dr.bom.map((b) => ({ k: norm(b.material), qtyPerDoor: b.qty, wastePct: b.wastePct, color: b.color, scalesWithArea: b.scalesWithArea }))
      : null;
    const build = (): { itemId: string; qtyPerDoor: number; wastePct: number; color: string | null; scalesWithArea: boolean }[] =>
      newLines
        ? newLines.map((l) => {
            const id = idByName.get(l.k);
            if (!id) throw new Error(`المادة «${l.k}» لم تُنشأ، لا يمكن حفظ الـ BOM.`);
            return { itemId: id, qtyPerDoor: l.qtyPerDoor, wastePct: l.wastePct, color: l.color, scalesWithArea: l.scalesWithArea };
          })
        : exLines;

    // diff (new items have no id yet: any BOM that references one is an update by definition)
    const ch: string[] = [];
    if (exMinutes) {
      for (const st of ['cutting', 'assembly', 'finishing', 'packing'] as const) if (!same(exMinutes[st], minutes[st])) ch.push(`دقائق ${choiceLabel(STATION_CHOICES, st)}: ${exMinutes[st]} ← ${minutes[st]}`);
    } else ch.push('BOM جديد');
    if (newLines) {
      const unresolved = newLines.some((l) => !idByName.get(l.k));
      const exMap = new Map(exLines.map((l) => [lineKey(l.itemId, l.color), l]));
      if (unresolved) {
        ch.push(`${newLines.length} سطر (فيها مواد جديدة)`);
        // the sheet replaces the whole BOM: say how many current lines disappear (new materials can't match an existing line)
        const nextKeys = new Set(newLines.flatMap((l) => { const id = idByName.get(l.k); return id ? [lineKey(id, l.color)] : []; }));
        const removed = exLines.filter((l) => !nextKeys.has(lineKey(l.itemId, l.color))).length;
        if (removed) ch.push(`-${removed} سطر محذوف (الورقة تستبدل كل أسطر الموديل)`);
      } else {
        const next = newLines.map((l) => ({ ...l, itemId: idByName.get(l.k)! }));
        let added = 0, changed = 0;
        for (const l of next) {
          const o = exMap.get(lineKey(l.itemId, l.color));
          if (!o) added++;
          else if (!same(o.qtyPerDoor, l.qtyPerDoor) || !same(o.wastePct, l.wastePct) || o.scalesWithArea !== l.scalesWithArea) changed++;
        }
        const nextKeys = new Set(next.map((l) => lineKey(l.itemId, l.color)));
        const removed = exLines.filter((l) => !nextKeys.has(lineKey(l.itemId, l.color))).length;
        if (added) ch.push(`+${added} سطر`);
        if (changed) ch.push(`${changed} سطر معدَّل`);
        if (removed) ch.push(`-${removed} سطر محذوف (الورقة تستبدل كل أسطر الموديل)`);
      }
    }
    const status: Status = !ex ? 'create' : ch.length ? 'update' : 'unchanged';
    actions.push({
      sheet: dr.bom.length ? 'bom' : 'models', name: label, status,
      detail: `${status === 'unchanged' ? '' : ch.join('؛ ')}${dr.bom.length ? '' : ' (الدقائق فقط، الأسطر كما هي)'}`.trim(),
      run: status === 'unchanged' ? undefined : async () => {
        await api.request('PUT', `/boms/${encodeURIComponent(dr.product.id)}`, { body: { lines: build(), processMinutes: minutes }, ifMatch: ex ? String(ex.version) : undefined });
      },
    });
  }
  return { actions, issues, notes };
}

/* ------------------------------------------------------------------ output */
const STATUS_AR: Record<Status, string> = { create: 'إنشاء', update: 'تحديث', unchanged: 'بلا تغيير', error: 'خطأ' };

function printPlan(plan: Plan, d: FactoryData): void {
  const sheets: SheetKey[] = ['settings', 'stations', 'materials', 'models', 'bom'];
  console.log('\nخطة الاستيراد (لن يُكتب شيء)');
  console.log('='.repeat(72));
  for (const sk of sheets) {
    const acts = plan.actions.filter((a) => a.sheet === sk);
    const errs = plan.issues.filter((i) => i.sheet === SHEET[sk]);
    if (!acts.length && !errs.length) continue;
    const c = (s: Status): number => acts.filter((a) => a.status === s).length;
    console.log(`\n«${SHEET[sk]}»  إنشاء: ${c('create')} | تحديث: ${c('update')} | بلا تغيير: ${c('unchanged')} | أخطاء: ${errs.length}`);
    for (const a of acts) console.log(`  [${STATUS_AR[a.status]}] ${a.name}${a.detail ? ' — ' + a.detail : ''}`);
    for (const e of errs) console.log('  [خطأ] ' + formatIssue(e));
  }
  void d;
}

async function main(): Promise<number> {
  const { positionals, flags, values } = parseArgs(process.argv.slice(2), ['api']);
  const file = positionals[0];
  if (!file) {
    console.error('الاستخدام: npm run factory:import -- <file.xlsx> [--dry-run] [--api <base>] [--create-stations]');
    return 2;
  }
  const dry = flags.has('dry-run');

  // 1) the file itself: any error stops everything, before the API is even contacted
  const { data, errors, warnings } = await readFactoryWorkbook(resolve(file));
  for (const w of warnings) console.warn('تنبيه: ' + formatIssue(w));
  if (errors.length) {
    console.error(`\nفي الملف ${errors.length} خطأ، لم يُكتب شيء. صحّحها ثم أعد المحاولة:`);
    for (const e of errors) console.error(' - ' + formatIssue(e));
    return 1;
  }

  // 2) live data
  const email = process.env['RAWAQ_EMAIL'];
  const password = process.env['RAWAQ_PASSWORD'];
  if (!email || !password) { console.error('عيّن بيانات الدخول كمتغيرات بيئة: RAWAQ_EMAIL و RAWAQ_PASSWORD (لا تكتبها داخل الكود).'); return 2; }
  const api = new Api(values['api'] ?? DEFAULT_API, { email, password });
  let live: Live;
  try {
    await api.login();
    live = await loadLive(api, data.bom.some((b) => !b.example) || data.models.some((m) => !m.example));
  } catch (e) {
    console.error('تعذّر تحميل البيانات الحالية من الخادم: ' + errMsg(e));
    return 1;
  }

  // 3) plan; validation errors found against the live data also stop before any write
  const plan = buildPlan(api, data, live, { createStations: flags.has('create-stations') });
  for (const n of plan.notes) console.warn('ملاحظة: ' + n);
  if (plan.issues.length) {
    printPlan(plan, data);
    console.error(`\nتوجد ${plan.issues.length} أخطاء، لم يُكتب شيء. صحّحها ثم أعد المحاولة.`);
    return 1;
  }
  if (!plan.actions.length) { console.log('لا يوجد شيء للاستيراد (كل الأوراق فارغة أو أسطرها أمثلة).'); return 0; }
  if (dry) {
    printPlan(plan, data);
    console.log('\nهذا تشغيل تجريبي (--dry-run): لم يُكتب شيء.');
    return 0;
  }

  // 4) write, in dependency order (stock items before the BOMs that use them)
  const order: SheetKey[] = ['settings', 'stations', 'materials', 'models', 'bom'];
  let done = 0, failed = 0;
  for (const sk of order) {
    for (const a of plan.actions.filter((x) => x.sheet === sk)) {
      if (a.status === 'unchanged' || !a.run) continue;
      try {
        await a.run();
        done++;
        console.log(`تم [${STATUS_AR[a.status]}] «${SHEET[sk]}» ${a.name}`);
      } catch (e) {
        failed++;
        console.error(`فشل [${STATUS_AR[a.status]}] «${SHEET[sk]}» ${a.name}: ${errMsg(e)}${e instanceof ApiError && (e.status === 412 || e.status === 409) ? ' (تغيّر السجل أثناء التشغيل: أعد المحاولة)' : ''}`);
      }
    }
  }
  console.log(`\nانتهى: ${done} عملية نجحت، ${failed} فشلت، ${plan.actions.filter((a) => a.status === 'unchanged').length} بلا تغيير.`);
  return failed ? 1 : 0;
}

main().then((c) => { process.exitCode = c; }).catch((e) => { console.error(errMsg(e)); process.exitCode = 1; });
