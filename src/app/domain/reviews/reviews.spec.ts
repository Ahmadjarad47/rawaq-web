import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REVIEW_SETTINGS, canModerate, canRequestAgain, distributionBars, googleUrlOk, isLowRating, isRating, percent, reviewProblems, reviewSettingsProblems,
} from './reviews';

describe('reviews domain', () => {
  it('a rating is a whole number from 1 to 5 and 2 or less is low', () => {
    expect([0, 1, 5, 6, 2.5].map(isRating)).toEqual([false, true, true, false, false]);
    expect([1, 2, 3, null, undefined].map(isLowRating)).toEqual([true, true, false, false, false]);
  });

  it('names the failed rules like the API does', () => {
    expect(reviewProblems(5, 'جيد', 'أحمد')).toEqual([]);
    expect(reviewProblems(6, 'x'.repeat(1001), 'y'.repeat(61))).toEqual(['rating', 'comment', 'displayName']);
    expect(reviewProblems(0, '', '')).toEqual(['rating']);
  });

  it('approve needs the consent and a submitted or hidden review, hide a submitted or approved one', () => {
    expect(canModerate('submitted', true, 'approve')).toBe(true);
    expect(canModerate('submitted', false, 'approve')).toBe(false);
    expect(canModerate('hidden', true, 'approve')).toBe(true);
    expect(canModerate('approved', true, 'approve')).toBe(false);
    expect(canModerate('requested', true, 'approve')).toBe(false);
    expect(canModerate('approved', false, 'hide')).toBe(true);
    expect(canModerate('hidden', false, 'hide')).toBe(false);
    expect(canModerate('pending', false, 'hide')).toBe(false);
  });

  it('a request can be sent again until it was submitted or sent three times', () => {
    expect(canRequestAgain('pending', 0)).toBe(true);
    expect(canRequestAgain('requested', 2)).toBe(true);
    expect(canRequestAgain('requested', 3)).toBe(false);
    expect(canRequestAgain('submitted', 1)).toBe(false);
  });

  it('draws the distribution relative to its widest bar', () => {
    expect(distributionBars([0, 0, 1, 2, 4]).map((b) => b.pct)).toEqual([0, 0, 25, 50, 100]);
    expect(distributionBars([0, 0, 0, 0, 0]).every((b) => b.pct === 0)).toBe(true);
    expect(percent(0.756)).toBe(76);
  });

  it('only an https address (or nothing) is a Google link', () => {
    expect(['', 'https://g.page/r/x', 'http://g.page/r/x', 'ftp://x', 'nonsense', 'https://' + 'a'.repeat(300)].map(googleUrlOk)).toEqual([true, true, false, false, false, false]);
  });

  it('checks the settings limits', () => {
    expect(reviewSettingsProblems(DEFAULT_REVIEW_SETTINGS)).toEqual([]);
    expect(reviewSettingsProblems({ enabled: true, delayDays: 15, linkValidDays: 6, googleReviewUrl: 'http://x' })).toEqual(['delayDays', 'linkValidDays', 'googleReviewUrl']);
    expect(reviewSettingsProblems({ enabled: false, delayDays: 0, linkValidDays: 180, googleReviewUrl: null })).toEqual([]);
  });
});
