/**
 * Back-test the delivery-ETA engine against the factory's real past orders.
 *   npm run factory:backtest -- <file.xlsx> [--api <base>] [--offline] [--include-examples]
 * Live: the public snapshot + catalogue are read from the API (anonymous endpoints, no login needed).
 * --offline: no API; the engine's built-in default snapshot is used and unknown models count as PVC / plain.
 */
import { resolve } from 'node:path';
import { EtaSnapshotDto, etaSnapshotFromDto } from '../../src/app/data/http/insights.mapper';
import { PublicProductDto, productFromDto } from '../../src/app/data/http/catalog.mapper';
import { Product } from '../../src/app/domain/catalog/product';
import { EtaSnapshot, defaultSnapshot } from '../../src/app/domain/planning/eta-engine';
import { today } from '../../src/app/domain/shared/dates';
import { Api, ApiError, DEFAULT_API, parseArgs } from './api';
import { BacktestResult, runBacktest } from './backtest-core';
import { formatIssue } from './common';
import { readFactoryWorkbook } from './read';

const f1 = (n: number): string => (Math.round(n * 100) / 100).toFixed(2);
const sign = (n: number): string => (n > 0 ? '+' : '') + n;

export function printReport(res: BacktestResult, source: string, minLeadDays = 0): void {
  console.log(`\nنتيجة الاختبار الرجعي (${source})`);
  console.log('='.repeat(60));
  console.log(`عدد الطلبات المقاسة : ${res.count}${res.skipped.length ? `  (تم تخطي ${res.skipped.length})` : ''}`);
  if (!res.count) { console.log('لا توجد طلبات صالحة للقياس.'); return; }
  console.log(`متوسط الخطأ المطلق MAE : ${f1(res.mae)} يوم`);
  console.log(`الانحياز (التقدير - الفعلي) : ${f1(res.bias)} يوم  ${res.bias > 0.25 ? '(المحرك يعطي مواعيد أبطأ من الواقع)' : res.bias < -0.25 ? '(المحرك يعطي مواعيد أسرع من الواقع)' : '(متوازن)'}`);
  console.log(`ضمن ±1 يوم : ${f1(res.within1Pct)} %`);

  console.log('\nأسوأ 10 طلبات (الخطأ = التقدير - الفعلي بأيام العمل):');
  console.log(['السطر', 'التاريخ', 'الموديل', 'الكمية', 'التقدير', 'الفعلي', 'الخطأ', 'سبب التأخير'].join(' | '));
  for (const w of res.worst) {
    console.log([w.row, w.date, w.model + (w.guessedModel ? ' *' : ''), w.qty, w.predicted, w.actual, sign(w.error), w.delayReason ?? '-'].join(' | '));
  }
  if (res.worst.some((w) => w.guessedModel)) console.log('* الموديل غير موجود في الكتالوج: حُسب كباب PVC سادة.');

  console.log('\nتغيير كفاءة الإنتاج (efficiencyPct) وأثره على MAE:');
  console.log(['الكفاءة %', 'MAE', 'الانحياز'].join(' | '));
  for (const p of res.sweep) {
    const marks = [p.efficiencyPct === res.currentEfficiencyPct ? 'الحالية' : '', p.efficiencyPct === res.bestEfficiencyPct ? 'الأفضل' : ''].filter(Boolean).join('، ');
    console.log([String(p.efficiencyPct).padStart(3), f1(p.mae), f1(p.bias), marks].join(' | '));
  }
  const flat = new Set(res.sweep.map((p) => f1(p.mae))).size === 1;
  const floored = minLeadDays > 0 && res.worst.some((w) => w.predicted === minLeadDays);
  if (flat) console.log(floored
    ? `\nالنتيجة ثابتة عند كل القيم: «أقل مدة تسليم» (${minLeadDays} يوم) في الإعدادات تغطي على الحساب. صفّرها مؤقتاً لتقيس الكفاءة.`
    : '\nالنتيجة ثابتة عند كل القيم: الكفاءة لا تغيّر التقدير لهذه الطلبات (الطلبات صغيرة والحساب يُقرَّب لأعلى يوم). جرّب بيانات أكثر أو طلبات أكبر.');
  else console.log(`\nالقيمة المقترحة لكفاءة الإنتاج: ${res.bestEfficiencyPct} % (الحالية ${res.currentEfficiencyPct} %). هذا اقتراح من بيانات الملف فقط، راجعه قبل تطبيقه.`);
}

async function main(): Promise<number> {
  const { positionals, flags, values } = parseArgs(process.argv.slice(2), ['api']);
  const file = positionals[0];
  if (!file) {
    console.error('الاستخدام: npm run factory:backtest -- <file.xlsx> [--api <base>] [--offline] [--include-examples]');
    return 2;
  }
  const { data, errors, warnings } = await readFactoryWorkbook(resolve(file));
  for (const w of warnings) console.warn('تنبيه: ' + formatIssue(w));
  if (errors.length) {
    console.error(`\nفي الملف ${errors.length} خطأ، صحّحها ثم أعد المحاولة:`);
    for (const e of errors) console.error(' - ' + formatIssue(e));
    return 1;
  }
  const offline = flags.has('offline');
  let history = data.history;
  if (!flags.has('include-examples')) history = history.filter((h) => !h.example);
  if (!history.length) { console.error('ورقة «الطلبات السابقة» فارغة (أسطر المثال تُتجاهل إلا مع --include-examples).'); return 1; }

  let snapshot: EtaSnapshot;
  let products: Product[] = [];
  let source: string;
  if (offline) {
    snapshot = defaultSnapshot(today());
    source = 'بدون اتصال: لقطة المحرك الافتراضية';
  } else {
    const api = new Api(values['api'] ?? DEFAULT_API);
    try {
      snapshot = etaSnapshotFromDto(await api.get<EtaSnapshotDto>('/public/eta-snapshot', undefined, true), today());
      products = (await api.get<PublicProductDto[]>('/public/products', undefined, true)).map(productFromDto);
    } catch (e) {
      if (e instanceof ApiError) { console.error('تعذّر تحميل بيانات المصنع من الخادم: ' + e.describe() + '\nاستخدم --offline لتجربة الحساب دون خادم.'); return 1; }
      throw e;
    }
    source = `لقطة حيّة من ${api.base}`;
  }
  const res = runBacktest(history, snapshot, products, { fallbackUnknownModel: offline });
  for (const s of res.skipped) console.warn(`تخطي — الورقة «الطلبات السابقة» السطر ${s.row}: ${s.message}`);
  printReport(res, source, snapshot.planning?.minLeadDays ?? 0);
  return res.count ? 0 : 1;
}

main().then((c) => { process.exitCode = c; }).catch((e) => { console.error(e); process.exitCode = 1; });
