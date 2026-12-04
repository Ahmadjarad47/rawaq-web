import { repoToken } from './repository';
import { Job, Team } from '../../domain/delivery/delivery';

export const TEAMS = repoToken<Team>('teams');
export const JOBS = repoToken<Job>('jobs');
