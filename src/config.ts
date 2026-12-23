/**
 * Site configuration. This file ships to the browser, so never put secrets here.
 * v1 is completely free: every feature is available with no account, payment or licence.
 */

export const APP_NAME = 'Landlord Register-Ready';

/** Where the footer's "Report a bug or suggest a fix" link sends email. Public: it appears on every page. */
export const FEEDBACK_EMAIL = 'feedback@landlordchecklist.uk';

const FEEDBACK_SUBJECT = `${APP_NAME}: bug report or suggestion`;
const FEEDBACK_BODY = 'Page:\nWhat went wrong or could be improved:';

/** mailto: URL with a pre-filled subject and body. */
export function feedbackMailto(): string {
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(FEEDBACK_SUBJECT)}&body=${encodeURIComponent(FEEDBACK_BODY)}`;
}
