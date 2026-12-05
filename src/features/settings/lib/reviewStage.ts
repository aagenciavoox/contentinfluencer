export const REVIEW_STAGE_PREFERENCE_KEY = 'script_review_stage';

export function isReviewStageEnabled(preferences: Readonly<Record<string, unknown>>): boolean {
  return preferences[REVIEW_STAGE_PREFERENCE_KEY] === true;
}
