/**
 * Goes to Payments > Subscriptions with the empty grant dialog open, in the same tab.
 *
 * Shown under a list only when it has a learner or course blocked for want of an active
 * subscription. Only a superuser can grant one (and open that page), so nobody else sees the button.
 */
import { Link } from 'react-router-dom';
import { Button } from '@openedx/paragon';
import { useIntl } from '@edx/frontend-platform/i18n';
import { useAdminCapabilities } from '@src/data/whoami';
import grantMessages from '@src/modules/payments/grantMessages';

/** Router state that tells the Subscriptions tab to open the grant dialog. */
export const OPEN_GRANT_STATE = { openGrant: true };

const GrantSubscriptionButton = () => {
  const intl = useIntl();
  const { data: capabilities } = useAdminCapabilities();
  if (!capabilities?.isSuperuser) { return null; }
  return (
    <div className="mt-2">
      <Button as={Link} to="/payments?tab=subscriptions" state={OPEN_GRANT_STATE} variant="outline-primary" size="sm">
        {intl.formatMessage(grantMessages.open)}
      </Button>
    </div>
  );
};

export default GrantSubscriptionButton;
