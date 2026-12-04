import { Station } from '../../domain/production/production';

export const seedStations = (): Station[] => [
  { id: 'st1', name: 'القص والتقطيع', nameEn: 'Cutting', kind: 'cutting', doorsPerDay: 18, active: true },
  { id: 'st2', name: 'التجميع', nameEn: 'Assembly', kind: 'assembly', doorsPerDay: 14, active: true },
  { id: 'st3', name: 'التشطيب والتغليف الحراري', nameEn: 'Finishing & lamination', kind: 'finishing', doorsPerDay: 12, active: true },
  { id: 'st4', name: 'التعبئة والتجهيز للشحن', nameEn: 'Packing', kind: 'packing', doorsPerDay: 20, active: true },
];
