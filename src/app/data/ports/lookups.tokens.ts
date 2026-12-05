import { repoToken } from './repository';
import { AppSettings, LookupItem } from '../../domain/lookups/lookup';
import { SiteProject } from '../../domain/site/site-content';

export const LOOKUPS = repoToken<LookupItem>('lookups');
export const SETTINGS = repoToken<AppSettings>('settings');
export const SITE_PROJECTS = repoToken<SiteProject>('site-projects');
