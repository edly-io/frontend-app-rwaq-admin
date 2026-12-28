/**
 * Confirm ending an admin grant, with a mandatory reason.
 *
 * WordPress is revoked first and the LMS after it. On any error the grant still shows as live, so
 * the dialog stays open with the reason and the admin can submit again: repeating is safe.
 *
 * Mount it only while it is open.
 */
import { useState } from 'react';
import { Alert } from '@openedx/paragon';
import { logError } from '@edx/frontend-platform/logging';
import { useIntl } from '@edx/frontend-platform/i18n';
import FormModal from '@src/components/FormModal';
import { useToast } from '@src/components/ToastContext';
import ReasonField, {
  ReasonValues, emptyReason, hasReason, resolveReason,
} from '@src/modules/users/components/ReasonField';
import usersMessages from '@src/modules/users/messages';
import { useRevokeSubscription } from '../data/hooks';
import type { SubscriptionRow } from '../data/types';
import messages, { refusalMessage } from '../grantMessages';

interface RevokeGrantModalProps {
  subscription: SubscriptionRow;
  onClose: () => void;
  /** Called after the revoke, to refresh the list behind the dialog. */
  onChanged: () => void;
}

const RevokeGrantModal = ({ subscription, onClose, onChanged }: RevokeGrantModalProps) => {
  const intl = useIntl();
  const { showToast } = useToast();
  const { mutateAsync, isPending } = useRevokeSubscription();
  const [reason, setReason] = useState<ReasonValues>(emptyReason);
  const [hasTriedSubmit, setHasTriedSubmit] = useState(false);
  const [error, setError] = useState('');
  const { learner } = subscription;

  const handleSubmit = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setHasTriedSubmit(true);
    if (!hasReason(reason) || isPending) { return; }
    setError('');
    try {
      await mutateAsync({ id: subscription.id, reason: resolveReason(reason) });
    } catch (requestError) {
      logError(requestError as Error);
      setError(intl.formatMessage(refusalMessage(requestError) ?? messages.revokeError));
      return;
    }
    showToast(intl.formatMessage(messages.revokeSuccess, { learner }));
    onChanged();
    onClose();
  };

  return (
    <FormModal
      title={intl.formatMessage(messages.revokeTitle)}
      isOpen
      // Closing during the request would hide a failure, and the learner would keep access.
      onClose={() => { if (!isPending) { onClose(); } }}
      onSubmit={handleSubmit}
      submitLabel={intl.formatMessage(messages.revokeSubmit)}
      cancelLabel={intl.formatMessage(messages.cancel)}
      isSubmitting={isPending}
      size="md"
      submitVariant="danger"
    >
      {error && <Alert variant="danger">{error}</Alert>}
      <p>{intl.formatMessage(messages.revokeBody, { learner })}</p>
      <ReasonField
        values={reason}
        onChange={setReason}
        error={hasTriedSubmit && !hasReason(reason) ? intl.formatMessage(usersMessages.reasonRequired) : undefined}
      />
    </FormModal>
  );
};

export default RevokeGrantModal;
