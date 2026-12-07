import { InspectionDto, JobDto, ProductionLoadDto, ProductionQueueDto, QualityQueueRowDto, StationDto, TeamDto } from './operations.mapper';

/** test fixtures: the API's operations rows */
export const stationRow = (over: Partial<StationDto> = {}): StationDto => ({
  id: 's1', name: 'القص', nameEn: 'Cutting', kind: 'cutting', doorsPerDay: 18, active: true, sortOrder: 0, version: 2, ...over,
});
export const loadBody = (over: Partial<ProductionLoadDto> = {}): ProductionLoadDto => ({
  capacity: 12, days: ['2026-12-07', '2026-12-08'],
  stations: [
    { station: stationRow(), days: [{ date: '2026-12-07', planned: 6.5, capacity: 18, over: false, pct: 36 }, { date: '2026-12-08', planned: 20, capacity: 18, over: true, pct: 100 }] },
    { station: stationRow({ id: 's3', name: 'التشطيب', nameEn: 'Finishing', kind: 'finishing', doorsPerDay: 12, sortOrder: 2 }), days: [{ date: '2026-12-07', planned: 6.5, capacity: 12, over: false, pct: 54 }, { date: '2026-12-08', planned: 0, capacity: 12, over: false, pct: 0 }] },
  ], ...over,
});
export const queueBody = (over: Partial<ProductionQueueDto> = {}): ProductionQueueDto => ({
  capacity: 12, firstWorkDay: '2026-12-07',
  rows: [
    { orderId: 'o1', orderNo: 'ORD-2026-00001', customerName: 'منى', doors: 3, dueDate: '2026-12-10', startDate: '2026-12-07', etaDate: '2026-12-07', lateByDays: 0, progress: 20, stage: 1 },
    { orderId: 'o2', orderNo: 'ORD-2026-00002', customerName: 'فهد', doors: 20, dueDate: '2026-12-08', startDate: '2026-12-07', etaDate: '2026-12-09', lateByDays: 1, progress: 0, stage: 0 },
  ], ...over,
});
export const qualityQueueRow = (over: Partial<QualityQueueRowDto> = {}): QualityQueueRowDto => ({
  orderId: 'o1', orderNo: 'ORD-2026-00001', customerName: 'منى', doors: 3, dueDate: '2026-12-10', rejects: 1, ...over,
});
export const inspectionRow = (over: Partial<InspectionDto> = {}): InspectionDto => ({
  id: 'qi1', orderId: 'o1', orderNo: 'ORD-2026-00001', customerName: 'منى', date: '2026-12-07', inspector: 'أحمد', outcome: 'rework', defectsCount: 1, stageBefore: 2, stageAfter: 1,
  notes: 'خدوش', version: 1,
  results: [
    { itemCode: 'dim-size', ar: 'المقاسات', en: 'Dimensions', category: 'dimension', pass: true },
    { itemCode: 'surf-clean', ar: 'السطح', en: 'Surface', category: 'surface', pass: false, note: 'يحتاج معالجة' },
  ], ...over,
});
export const teamRow = (over: Partial<TeamDto> = {}): TeamDto => ({
  id: 't1', name: 'فريق التوصيل أ', nameEn: 'Delivery A', kind: 'delivery', members: ['سالم', 'فهد'], active: true, version: 4, ...over,
});
export const jobRow = (over: Partial<JobDto> = {}): JobDto => ({
  id: 'j1', orderId: 'o1', orderNo: 'ORD-2026-00001', customerName: 'منى', kind: 'delivery', teamId: 't1', date: '2026-12-08', window: 'am', status: 'planned',
  address: 'فيلا القرين', notes: null, completedAt: null, version: 3, ...over,
});
