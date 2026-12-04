import { Job, Team } from '../../domain/delivery/delivery';
import { addDays, isoDate } from '../../domain/shared/dates';

export const seedTeams = (): Team[] => [
  { id: 'tm1', name: 'فريق التوصيل أ', nameEn: 'Delivery team A', kind: 'delivery', members: ['خالد العنزي', 'ناصر الهاجري'] },
  { id: 'tm2', name: 'فريق التوصيل ب', nameEn: 'Delivery team B', kind: 'delivery', members: ['سعود الرشيدي', 'بدر المطيري'] },
  { id: 'tm3', name: 'فريق التركيب أ', nameEn: 'Installation team A', kind: 'installation', members: ['محمد علي', 'إبراهيم حسن', 'سامي نور'] },
  { id: 'tm4', name: 'فريق التركيب ب', nameEn: 'Installation team B', kind: 'installation', members: ['رامي يوسف', 'عمر فاروق'] },
];

/** next working day (Sun–Thu) at or after offset days from today */
const wd = (offset: number): string => {
  let d = isoDate(offset);
  for (let i = 0; i < 3; i++) { const w = new Date(d + 'T00:00:00').getDay(); if (w === 5 || w === 6) d = addDays(d, 1); }
  return d;
};
export const seedJobs = (): Job[] => [
  { id: 'j1', orderId: 'ORD-2026-00003', kind: 'delivery', teamId: 'tm1', date: wd(0), window: 'am', status: 'on_the_way', address: 'فيلا القرين — قطعة 4' },
  { id: 'j2', orderId: 'ORD-2026-00007', kind: 'delivery', teamId: 'tm2', date: wd(0), window: 'pm', status: 'planned', address: 'برج السالمية — الطابق 12' },
  { id: 'j3', orderId: 'ORD-2026-00010', kind: 'installation', teamId: 'tm3', date: wd(0), window: 'am', status: 'planned', address: 'مجمع الري — مبنى ب' },
  { id: 'j4', orderId: 'ORD-2026-00013', kind: 'installation', teamId: 'tm4', date: wd(1), window: 'am', status: 'planned', address: 'شاليه الخيران' },
  { id: 'j5', orderId: 'ORD-2026-00015', kind: 'delivery', teamId: 'tm1', date: wd(1), window: 'pm', status: 'planned', address: 'مدرسة الجهراء', notes: 'التنسيق مع حارس البوابة' },
  { id: 'j6', orderId: 'ORD-2026-00019', kind: 'delivery', teamId: 'tm2', date: wd(2), window: 'am', status: 'planned', address: 'عمارة حولي' },
  { id: 'j7', orderId: 'ORD-2026-00022', kind: 'installation', teamId: 'tm3', date: wd(2), window: 'pm', status: 'planned', address: 'فيلا مشرف' },
  { id: 'j8', orderId: 'ORD-2026-00004', kind: 'delivery', teamId: 'tm1', date: isoDate(-1), window: 'am', status: 'failed', address: 'مستشفى الأحمدي', notes: 'الموقع مغلق — إعادة جدولة' },
  { id: 'j9', orderId: 'ORD-2026-00006', kind: 'delivery', teamId: 'tm2', date: isoDate(-2), window: 'pm', status: 'done', address: 'مكاتب شرق' },
  { id: 'j10', orderId: 'ORD-2026-00001', kind: 'installation', teamId: 'tm4', date: isoDate(-3), window: 'am', status: 'done', address: 'قسائم صباح السالم' },
];
