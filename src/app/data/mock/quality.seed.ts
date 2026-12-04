import { Inspection, InspectionResult, ALL_ITEMS, Outcome, countDefects } from '../../domain/quality/quality';
import { isoDate } from '../../domain/shared/dates';

const ITEMS = ALL_ITEMS.map((i) => i.id);
const make = (id: string, n: number, ago: number, inspector: string, outcome: Outcome, failed: string[], notes?: string): Inspection => {
  const results: InspectionResult[] = ITEMS.filter((i) => !i.startsWith('wpc') || n % 2 === 0)
    .map((itemId) => ({ itemId, pass: !failed.includes(itemId), ...(failed.includes(itemId) ? { note: 'يحتاج معالجة' } : {}) }));
  return { id, orderId: `ORD-2026-${String(n).padStart(5, '0')}`, date: isoDate(-ago), inspector, results, outcome, defectsCount: countDefects(results), notes };
};
export const seedInspections = (): Inspection[] => [
  make('qi1', 3, 22, 'أحمد الكندري', 'pass', []),
  make('qi2', 5, 19, 'أحمد الكندري', 'rework', ['surf-clean', 'fin-color'], 'خدوش على سطح الباب الثاني'),
  make('qi3', 5, 16, 'أحمد الكندري', 'pass', []),
  make('qi4', 8, 14, 'منى الشمري', 'pass', []),
  make('qi5', 9, 12, 'منى الشمري', 'reject', ['dim-size', 'dim-square', 'hw-hinges'], 'مقاس خاطئ — إعادة قص'),
  make('qi6', 9, 8, 'منى الشمري', 'pass', []),
  make('qi7', 12, 9, 'أحمد الكندري', 'rework', ['hw-hinges'], 'إعادة حفر مواضع المفصلات'),
  make('qi8', 12, 6, 'أحمد الكندري', 'pass', []),
  make('qi9', 14, 5, 'منى الشمري', 'pass', []),
  make('qi10', 16, 3, 'منى الشمري', 'rework', ['pvc-seam', 'surf-clean'], 'فراغ في التحام الحافة'),
  make('qi11', 18, 2, 'أحمد الكندري', 'pass', []),
  make('qi12', 20, 1, 'أحمد الكندري', 'pass', []),
];
