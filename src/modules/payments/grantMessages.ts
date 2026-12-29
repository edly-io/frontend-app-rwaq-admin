/** Texts of the grant and revoke dialogs. The API sends codes, and every code is worded here. */
import { defineMessages } from '@edx/frontend-platform/i18n';
import { getErrorStatus } from '@src/data/httpError';

const messages = defineMessages({
  // ── Grant dialog: the form ─────────────────────────────────────────────────
  open: { id: 'rwaq.admin.payments.grant.open', defaultMessage: 'Grant subscription' },
  title: { id: 'rwaq.admin.payments.grant.title', defaultMessage: 'Grant a subscription' },
  help: {
    id: 'rwaq.admin.payments.grant.help',
    defaultMessage: 'Learners get the subscription free of charge and an email about it. It ends on its end date and does not renew. It does not enroll them in any course.',
  },
  packageLabel: { id: 'rwaq.admin.payments.grant.package', defaultMessage: 'Package' },
  packageSelect: { id: 'rwaq.admin.payments.grant.package-select', defaultMessage: 'Choose a package' },
  packageOption: {
    id: 'rwaq.admin.payments.grant.package-option',
    defaultMessage: '{name}, {plan}, {price} {currency}',
    description: 'A subscription package in a dropdown: its name, monthly or yearly, and its price',
  },
  // The same texts as the Plan column of the list.
  monthly: { id: 'rwaq.admin.payments.subscriptions.plan.monthly', defaultMessage: 'Monthly' },
  yearly: { id: 'rwaq.admin.payments.subscriptions.plan.yearly', defaultMessage: 'Yearly' },
  packagesLoading: { id: 'rwaq.admin.payments.grant.packages-loading', defaultMessage: 'Loading packages…' },
  packagesEmpty: {
    id: 'rwaq.admin.payments.grant.packages-empty', defaultMessage: 'No subscription package is published on WordPress.',
  },
  packagesError: { id: 'rwaq.admin.payments.grant.packages-error', defaultMessage: 'Could not load the packages.' },
  packagesRetry: { id: 'rwaq.admin.payments.grant.packages-retry', defaultMessage: 'Load again' },
  emailsLabel: { id: 'rwaq.admin.payments.grant.emails', defaultMessage: 'Learner emails' },
  emailsHelp: {
    id: 'rwaq.admin.payments.grant.emails-help',
    defaultMessage: 'Separate addresses with commas, semicolons, spaces or new lines. Up to {max}.',
  },
  count: { id: 'rwaq.admin.payments.grant.count', defaultMessage: '{count} of {max}' },
  overMax: {
    id: 'rwaq.admin.payments.grant.over-max', defaultMessage: 'Grant a subscription to at most {max} learners at a time.',
  },
  invalidFormat: { id: 'rwaq.admin.payments.grant.invalid-format', defaultMessage: 'Not a valid email: {emails}' },
  reasonLabel: { id: 'rwaq.admin.payments.grant.reason', defaultMessage: 'Reason' },
  reasonHelp: {
    id: 'rwaq.admin.payments.grant.reason-help', defaultMessage: 'Kept on each learner\'s order and visible to other admins.',
  },
  submit: { id: 'rwaq.admin.payments.grant.submit', defaultMessage: 'Grant' },
  cancel: { id: 'rwaq.admin.payments.grant.cancel', defaultMessage: 'Cancel' },
  progress: { id: 'rwaq.admin.payments.grant.progress', defaultMessage: '{done} of {total} learners processed' },
  closeWarning: {
    id: 'rwaq.admin.payments.grant.close-warning',
    defaultMessage: 'Learners are still being processed. If you close now, the remaining learners are not sent and you will not see the results.',
  },
  closeAnyway: { id: 'rwaq.admin.payments.grant.close-anyway', defaultMessage: 'Close anyway' },

  // ── Grant dialog: the results ──────────────────────────────────────────────
  granted: { id: 'rwaq.admin.payments.grant.result.granted', defaultMessage: 'Granted ({count})' },
  already_subscribed: {
    id: 'rwaq.admin.payments.grant.result.already-subscribed', defaultMessage: 'Already subscribed ({count})',
  },
  unknown: { id: 'rwaq.admin.payments.grant.result.unknown', defaultMessage: 'Not confirmed ({count})' },
  not_sent: { id: 'rwaq.admin.payments.grant.result.not-sent', defaultMessage: 'Not sent ({count})' },
  failed: { id: 'rwaq.admin.payments.grant.result.failed', defaultMessage: 'Failed ({count})' },
  planEnds: { id: 'rwaq.admin.payments.grant.plan-ends', defaultMessage: '{plan}, ends {date} (UTC)' },
  ends: { id: 'rwaq.admin.payments.grant.ends', defaultMessage: 'Ends {date} (UTC)' },
  recovered: {
    id: 'rwaq.admin.payments.grant.recovered', defaultMessage: '{details}. Completed from an earlier attempt.',
  },
  missingInLms: {
    id: 'rwaq.admin.payments.grant.missing-in-lms',
    defaultMessage: 'Already subscribed on WordPress, but the LMS has no live subscription. Check that the order reached the LMS.',
  },
  unknownHelp: {
    id: 'rwaq.admin.payments.grant.unknown-help',
    defaultMessage: 'WordPress did not confirm this learner. They may already have the subscription. Try again to finish.',
  },
  retry: { id: 'rwaq.admin.payments.grant.retry', defaultMessage: 'Try again' },
  close: { id: 'rwaq.admin.payments.grant.close', defaultMessage: 'Close' },
  done: { id: 'rwaq.admin.payments.grant.done', defaultMessage: 'Done' },

  // ── Revoke dialog ──────────────────────────────────────────────────────────
  revokeOpen: { id: 'rwaq.admin.payments.revoke.open', defaultMessage: 'Revoke subscription' },
  revokeTitle: { id: 'rwaq.admin.payments.revoke.title', defaultMessage: 'Revoke subscription' },
  revokeBody: {
    id: 'rwaq.admin.payments.revoke.body',
    defaultMessage: 'This ends the subscription of {learner} now, here and on WordPress. They lose access to subscription content but stay enrolled in their courses.',
  },
  revokeSubmit: { id: 'rwaq.admin.payments.revoke.submit', defaultMessage: 'Revoke' },
  revokeSuccess: { id: 'rwaq.admin.payments.revoke.success', defaultMessage: 'The subscription of {learner} was revoked.' },
  revokeError: {
    id: 'rwaq.admin.payments.revoke.error', defaultMessage: 'Could not confirm that the subscription was revoked. Try again.',
  },
  grantId: { id: 'rwaq.admin.payments.grant.grant-id', defaultMessage: 'Grant ID' },
});

/** Why one learner could not be given the subscription. */
export const failureMessages = defineMessages({
  invalid_email: { id: 'rwaq.admin.payments.grant.code.invalid-email', defaultMessage: 'This is not a valid email address.' },
  no_account: { id: 'rwaq.admin.payments.grant.code.no-account', defaultMessage: 'No LMS account has this email.' },
  inactive_account: {
    id: 'rwaq.admin.payments.grant.code.inactive-account', defaultMessage: 'The LMS account is not active.',
  },
  out_of_sync: {
    id: 'rwaq.admin.payments.grant.code.out-of-sync',
    defaultMessage: 'This grant is live on WordPress but not on the LMS. Contact support.',
  },
  invalid_user: {
    id: 'rwaq.admin.payments.grant.code.invalid-user', defaultMessage: 'WordPress did not accept the email or username.',
  },
  user_creation_failed: {
    id: 'rwaq.admin.payments.grant.code.user-creation-failed', defaultMessage: 'WordPress could not find or create the account.',
  },
  save_failed: {
    id: 'rwaq.admin.payments.grant.code.save-failed', defaultMessage: 'WordPress could not save the subscription.',
  },
  other: { id: 'rwaq.admin.payments.grant.code.other', defaultMessage: 'WordPress refused this learner ({code}).' },
});

/** Why a whole request was refused. Nothing was created or revoked by it. */
export const conflictMessages = defineMessages({
  wordpress_not_configured: {
    id: 'rwaq.admin.payments.grant.conflict.not-configured', defaultMessage: 'The connection to WordPress is not configured.',
  },
  wordpress_unavailable: {
    id: 'rwaq.admin.payments.grant.conflict.unavailable', defaultMessage: 'WordPress can\'t be reached. Try again later.',
  },
  subscriptions_disabled: {
    id: 'rwaq.admin.payments.grant.conflict.disabled', defaultMessage: 'Subscriptions are switched off on WordPress.',
  },
  package_not_available: {
    id: 'rwaq.admin.payments.grant.conflict.package',
    defaultMessage: 'This package is no longer available. Choose another one and try again.',
  },
  subscriptions_unavailable: {
    id: 'rwaq.admin.payments.grant.conflict.not-ready', defaultMessage: 'Subscriptions are not ready on WordPress. Contact support.',
  },
  not_a_grant: {
    id: 'rwaq.admin.payments.grant.conflict.not-a-grant',
    defaultMessage: 'This subscription was paid for, so it can\'t be revoked here.',
  },
  wordpress_refused: {
    id: 'rwaq.admin.payments.grant.conflict.refused', defaultMessage: 'WordPress refused the request. Contact support.',
  },
  other: { id: 'rwaq.admin.payments.grant.conflict.other', defaultMessage: 'The request was refused.' },
});

/** The `code` of a refused request, or an empty string. */
export const refusalCode = (error: unknown): string => (
  (error as { response?: { data?: { code?: string } } })?.response?.data?.code ?? ''
);

/** The message for a request that was refused: a 4xx, so nothing was changed by it. null for anything else. */
export const refusalMessage = (error: unknown) => {
  const status = getErrorStatus(error);
  // A proxy can answer 408 after the request reached the server, so it confirms nothing.
  if (!status || status === 408 || status < 400 || status >= 500) { return null; }
  const code = refusalCode(error);
  return code in conflictMessages ? conflictMessages[code as keyof typeof conflictMessages] : conflictMessages.other;
};

export default messages;
