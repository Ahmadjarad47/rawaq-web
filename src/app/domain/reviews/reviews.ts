/** Post-installation reviews (part 25): the public review page, the testimonials of the site and the office's moderation. Pure TS, no Angular. Mirrors docs/modules/25-reviews.md of the API. */

export const REVIEW_STATUSES = ['pending', 'requested', 'submitted', 'approved', 'hidden'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export type ReviewAction = 'approve' | 'hide';
/** what the public page shows (R4): the form, the thank-you page or the expired-link page */
export type PublicReviewState = 'open' | 'submitted' | 'expired';

export const MIN_RATING = 1;
export const MAX_RATING = 5;
export const RATING_VALUES = [1, 2, 3, 4, 5] as const;
export const COMMENT_MAX = 1000;
export const DISPLAY_NAME_MAX = 60;
export const NOTE_MAX = 300;
/** a review with this rating or lower raises an alert for the office (R9) */
export const LOW_RATING = 2;
export const MAX_REQUESTS = 3;
export const SITE_LIMIT_DEFAULT = 6;
export const SITE_LIMIT_MAX = 24;

/** the settings section `reviews` (setup.edit) */
export interface ReviewSettings { enabled: boolean; delayDays: number; linkValidDays: number; googleReviewUrl: string | null }
export const DEFAULT_REVIEW_SETTINGS: ReviewSettings = { enabled: true, delayDays: 1, linkValidDays: 60, googleReviewUrl: null };
export const REVIEW_DELAY_MAX = 14;
export const REVIEW_LINK_MIN = 7;
export const REVIEW_LINK_MAX = 180;
export const GOOGLE_URL_MAX = 300;

/** `GET /public/reviews/{token}`: no customer, no phone, no price, no order number; after the submit it has the stars and the Google link */
export interface PublicReview { state: PublicReviewState; companyName: string; companyNameEn: string; doorCount: number; installedOn: string; rating: number | null; googleReviewUrl: string | null }
/** `POST /public/reviews/{token}`: the Google link comes back for EVERY rating (no review gating) */
export interface ReviewSubmission { rating: number; comment: string; displayName: string; consentPublish: boolean }
export interface ReviewSubmitResult { googleReviewUrl: string | null }
/** one approved review on the public site (R13) */
export interface Testimonial { displayName: string; rating: number; comment: string | null; city: string | null; family: string | null; submittedOn: string }

/** one row of the office list */
export interface ReviewRow {
  id: string; orderId: string; orderNo: string; customerName: string; teamName: string | null; status: ReviewStatus; rating: number | null; comment: string | null;
  consentPublish: boolean; requestedAt: string | null; submittedAt: string | null; noPhone: boolean;
}
/** one review with its private link; `version` is the ETag */
export interface Review {
  id: string; orderId: string; orderNo: string; customerId: string; customerName: string; teamId: string | null; teamName: string | null; status: ReviewStatus; installedOn: string;
  requestedAt: string | null; requestCount: number; expiresOn: string | null; rating: number | null; comment: string | null; displayName: string | null; consentPublish: boolean;
  city: string | null; family: string | null; submittedAt: string | null; moderatedAt: string | null; moderationNote: string | null; noPhone: boolean; publicUrl: string; version: string;
}
export interface ReviewTeamSummary { teamId: string; name: string; count: number; average: number }
export interface ReviewSummary { count: number; average: number | null; distribution: number[]; responseRate: number; byTeam: ReviewTeamSummary[] }
export const EMPTY_REVIEW_SUMMARY: ReviewSummary = { count: 0, average: null, distribution: [0, 0, 0, 0, 0], responseRate: 0, byTeam: [] };
export interface ReviewRequestResult { reviewId: string; status: ReviewStatus; requestCount: number; publicUrl: string }
/** the review line of the order page (the order response of the API) */
export interface OrderReview { status: ReviewStatus; rating: number | null }

export const isRating = (n: number): boolean => Number.isInteger(n) && n >= MIN_RATING && n <= MAX_RATING;
export const isLowRating = (n: number | null | undefined): boolean => n != null && n <= LOW_RATING;
/** R5 rule names that fail (`rating`, `comment`, `displayName`); empty means the review is good (mirrors `Review.Validate`) */
export function reviewProblems(rating: number, comment: string, displayName: string): ('rating' | 'comment' | 'displayName')[] {
  const out: ('rating' | 'comment' | 'displayName')[] = [];
  if (!isRating(rating)) out.push('rating');
  if (comment.trim().length > COMMENT_MAX) out.push('comment');
  if (displayName.trim().length > DISPLAY_NAME_MAX) out.push('displayName');
  return out;
}
/** R10: approve needs a submitted or hidden review WITH the customer's consent; hide a submitted or approved one */
export function canModerate(status: ReviewStatus, consent: boolean, action: ReviewAction): boolean {
  return action === 'approve' ? (status === 'submitted' || status === 'hidden') && consent : status === 'submitted' || status === 'approved';
}
/** R12: a manual request goes to a review that was not submitted yet and has fewer than three requests */
export const canRequestAgain = (status: ReviewStatus, requestCount: number): boolean => (status === 'pending' || status === 'requested') && requestCount < MAX_REQUESTS;
/** the share of reviews answered, as a whole percent */
export const percent = (rate: number): number => Math.round(rate * 100);
/** the widest bar of the distribution is 100%, so the others are relative (an empty distribution is all zeros) */
export function distributionBars(d: number[]): { stars: number; n: number; pct: number }[] {
  const max = Math.max(1, ...d);
  return RATING_VALUES.map((stars) => ({ stars, n: d[stars - 1] ?? 0, pct: Math.round(((d[stars - 1] ?? 0) / max) * 100) }));
}
/** only an https address is a Google link (R15) */
export const googleUrlOk = (url: string): boolean => {
  const u = url.trim();
  if (!u) return true;
  if (u.length > GOOGLE_URL_MAX || !u.startsWith('https://')) return false;
  try { return !!new URL(u).hostname; } catch { return false; }
};
/** R15 rule names that fail (`delayDays`, `linkValidDays`, `googleReviewUrl`) */
export function reviewSettingsProblems(s: ReviewSettings): ('delayDays' | 'linkValidDays' | 'googleReviewUrl')[] {
  const out: ('delayDays' | 'linkValidDays' | 'googleReviewUrl')[] = [];
  if (!Number.isInteger(s.delayDays) || s.delayDays < 0 || s.delayDays > REVIEW_DELAY_MAX) out.push('delayDays');
  if (!Number.isInteger(s.linkValidDays) || s.linkValidDays < REVIEW_LINK_MIN || s.linkValidDays > REVIEW_LINK_MAX) out.push('linkValidDays');
  if (!googleUrlOk(s.googleReviewUrl ?? '')) out.push('googleReviewUrl');
  return out;
}
