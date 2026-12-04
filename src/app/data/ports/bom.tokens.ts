import { repoToken } from './repository';
import { Bom } from '../../domain/bom/bom';

export const BOMS = repoToken<Bom>('boms');
