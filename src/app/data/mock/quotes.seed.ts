import { Quote } from '../../domain/quotes/quote';
import { addWorkDays, isoDate } from '../../domain/shared/dates';

export const seedQuotes = (): Quote[] => [
  {
    id: 'Q-0002', no: 'Q-0002', customerName: 'منى عبدالرحمن', phone: '+965 9977 1020', email: 'mona@example.com', city: 'مشرف', status: 'contacted', source: 'configurator',
    createdAt: isoDate(-3), eta: addWorkDays(isoDate(-3), 9), total: 856,
    lines: [{ productId: 'p6', productName: 'باب WPC مودرن', productNameEn: 'WPC Modern Door', type: 'WPVC', family: 'modern', color: 'oak', width: 100, height: 220, qty: 8, unitPrice: 89, accessories: [{ id: 'handle', price: 6 }, { id: 'lock', price: 8 }, { id: 'hinges', price: 4 }], lineTotal: 856 }],
  },
  {
    id: 'Q-0001', no: 'Q-0001', customerName: 'شركة الأفق للمقاولات', phone: '+965 2255 0909', city: 'الجهراء', status: 'new', source: 'contact', notes: 'نحتاج عرض سعر لـ 60 باب لمشروع عمارات',
    createdAt: isoDate(-1), total: 0, lines: [],
  },
];
