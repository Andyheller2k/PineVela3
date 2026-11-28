const reviewLabels = {
  delete: 'deletion review',
  ban: 'ban review',
  restrict: 'feature restriction review',
  restore: 'review to restore access',
  'close-manager': 'manager portal closure review',
  'block-email': 'review to block email registrations',
  'allow-email': 'review to allow email registrations',
} as const;

export type PendingAccountReview = keyof typeof reviewLabels;

export const ACCOUNT_ALREADY_UNDER_REVIEW = 'account_already_under_review';
export const EMAIL_REGISTRATION_BLOCKED = 'email_registration_blocked';
export const EMAIL_REGISTRATION_BLOCKED_MESSAGE = 'This email cannot be used to create a PineVela account. Contact PineVela customer service for help.';

export function accountAlreadyUnderReview(action: PendingAccountReview) {
  return `This account is already under a ${reviewLabels[action]}.`;
}
