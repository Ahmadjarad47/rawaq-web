import { repoToken } from './repository';
import { Station } from '../../domain/production/production';

export const STATIONS = repoToken<Station>('stations');
