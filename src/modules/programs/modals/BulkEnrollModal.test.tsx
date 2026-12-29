import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWrapper } from '@src/setupTest';
import { useBulkEnrollLearners } from '../data/hooks';
import BulkEnrollModal from './BulkEnrollModal';

jest.mock('@src/data/whoami', () => ({ useAdminCapabilities: () => ({ data: { isSuperuser: true } }) }));
jest.mock('../data/hooks', () => ({ useBulkEnrollLearners: jest.fn() }));
jest.mock('@src/components/ToastContext', () => ({ useToast: () => ({ showToast: jest.fn() }) }));

it('sends the selected auto-enroll option and displays invited people', async () => {
  const mutateAsync = jest.fn().mockResolvedValue({
    enrolled: [], alreadyEnrolled: [], failed: [], courseFailures: [], invited: [{ email: 'new@example.com' }],
  });
  (useBulkEnrollLearners as jest.Mock).mockReturnValue({ mutateAsync, isPending: false });
  renderWrapper(<BulkEnrollModal isOpen onClose={jest.fn()} uuid="program-id" />);
  fireEvent.change(screen.getByLabelText('Email addresses'), { target: { value: 'new@example.com' } });
  fireEvent.click(screen.getByRole('checkbox', { name: /auto enroll people/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Enroll learners' }));
  await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({
    emails: 'new@example.com', reason: '', autoEnroll: true, notify: false,
  }));
  expect(await screen.findByText('1 person invited.')).toBeInTheDocument();
});

it('allows notifying without auto enrollment', async () => {
  const mutateAsync = jest.fn().mockResolvedValue({
    enrolled: [], alreadyEnrolled: [], failed: [], courseFailures: [], invited: [], notificationFailures: [],
  });
  (useBulkEnrollLearners as jest.Mock).mockReturnValue({ mutateAsync, isPending: false });
  renderWrapper(<BulkEnrollModal isOpen onClose={jest.fn()} uuid="program-id" />);
  fireEvent.change(screen.getByLabelText('Email addresses'), { target: { value: 'new@example.com' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Notify by email' }));
  fireEvent.click(screen.getByRole('button', { name: 'Enroll learners' }));
  await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({
    emails: 'new@example.com', reason: '', autoEnroll: false, notify: true,
  }));
});

describe('for a subscription program', () => {
  const failure = (email: string, code: string, reason: string) => ({ email, code, reason });
  const enroll = async (failed: object[]) => {
    const mutateAsync = jest.fn().mockResolvedValue({
      enrolled: [], alreadyEnrolled: [], failed, courseFailures: [], invited: [], notificationFailures: [],
    });
    (useBulkEnrollLearners as jest.Mock).mockReturnValue({ mutateAsync, isPending: false });
    renderWrapper(<BulkEnrollModal isOpen onClose={jest.fn()} uuid="program-id" isSubscription />);
    expect(screen.queryByLabelText('Reason (optional)')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /auto enroll people/i })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Notify by email' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Email addresses'), { target: { value: 'a@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enroll learners' }));
    await screen.findByText('No learners were enrolled.');
  };

  it('lists refused learners with one grant button under them', async () => {
    await enroll([
      failure('a@example.com', 'no_subscription', 'This learner has no active subscription.'),
      failure('b@example.com', 'no_subscription', 'This learner has no active subscription.'),
      failure('c@example.com', 'no_account', 'No active account uses this email address.'),
    ]);
    expect(screen.getAllByText(/This learner has no active subscription\./)).toHaveLength(2);
    expect(screen.getByText(/No active account uses this email address\./)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Grant subscription' })).toHaveLength(1);
  });

  it('has no grant button when the only refused emails have no account', async () => {
    await enroll([failure('c@example.com', 'no_account', 'No active account uses this email address.')]);
    expect(screen.queryByRole('link', { name: 'Grant subscription' })).not.toBeInTheDocument();
  });
});
