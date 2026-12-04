import { repoToken } from './repository';
import { Inspection } from '../../domain/quality/quality';

export const INSPECTIONS = repoToken<Inspection>('inspections');
