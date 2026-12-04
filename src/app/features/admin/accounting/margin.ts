import { PillKind } from '../../../shared/ui';
import { LOW_MARGIN_PCT } from '../../../domain/accounting/accounting';

export const marginKind = (pct: number): PillKind => (pct < LOW_MARGIN_PCT ? 'bad' : pct < LOW_MARGIN_PCT + 10 ? 'warn' : 'ok');
