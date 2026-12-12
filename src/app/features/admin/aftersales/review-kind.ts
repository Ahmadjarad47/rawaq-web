import { ReviewStatus } from '../../../domain/reviews/reviews';
import { PillKind } from '../../../shared/ui';

/** the pill colour of each review status: a submitted review waits for the office (warn), a published one is green */
export const REVIEW_KIND: Record<ReviewStatus, PillKind> = { pending: 'neutral', requested: 'info', submitted: 'warn', approved: 'ok', hidden: 'neutral' };
