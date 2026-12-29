/**
 * A picker option greyed out because the learner has no active subscription, with a tooltip saying so.
 *
 * It is only marked disabled (aria-disabled) and ignores clicks: a disabled <button> fires no
 * mouse events and takes no focus, so its tooltip would never show.
 */
import type { ReactNode } from 'react';
import { OverlayTrigger, Tooltip } from '@openedx/paragon';
import { defineMessages, useIntl } from '@edx/frontend-platform/i18n';

const messages = defineMessages({
  tooltip: {
    id: 'rwaq.admin.picker.noSubscription',
    defaultMessage: 'This learner has no active subscription. Grant them one first.',
    description: 'Tooltip on a learner or course that cannot be picked because the learner has no Rwaq subscription',
  },
});

const NoSubscriptionOption = ({ id, children }: { id: string; children: ReactNode }) => {
  const intl = useIntl();
  return (
    <OverlayTrigger placement="top" overlay={<Tooltip id={id}>{intl.formatMessage(messages.tooltip)}</Tooltip>}>
      <button type="button" className="rwaq-course-picker__option" aria-disabled="true">
        {children}
      </button>
    </OverlayTrigger>
  );
};

export default NoSubscriptionOption;
