import { repoToken } from './repository';
import { Quote } from '../../domain/quotes/quote';

export const QUOTES = repoToken<Quote>('quotes');
