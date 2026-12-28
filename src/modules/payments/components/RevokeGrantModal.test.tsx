/** Revoke dialog: the reason is required, and an error keeps the dialog open to try again. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWrapper } from '@src/setupTest';
import * as hooks from '../data/hooks';
import type { SubscriptionRow } from '../data/types';
import RevokeGrantModal from './RevokeGrantModal';

jest.mock('../data/hooks', () => ({ useRevokeSubscription: jest.fn() }));
jest.mock('@edx/frontend-platform/logging', () => ({ logError: jest.fn() }));

const revoke = jest.fn();
const onClose = jest.fn();
const onChanged = jest.fn();

const open = () => renderWrapper(
  <RevokeGrantModal
    subscription={{ id: 4, learner: 'buyer5' } as SubscriptionRow}
    onClose={onClose}
    onChanged={onChanged}
  />,
);
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
const chooseReason = () => fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Testing / QA' } });

beforeEach(() => {
  jest.resetAllMocks();
  (hooks.useRevokeSubscription as jest.Mock).mockReturnValue({ mutateAsync: revoke, isPending: false });
});

it('needs a reason', () => {
  open();
  submit();
  expect(screen.getByText('A reason is required.')).toBeInTheDocument();
  expect(revoke).not.toHaveBeenCalled();
});

it('cannot be closed while the request runs', () => {
  (hooks.useRevokeSubscription as jest.Mock).mockReturnValue({ mutateAsync: revoke, isPending: true });
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(screen.getByRole('button', { name: /close/i }));
  expect(onClose).not.toHaveBeenCalled();
});

it('revokes, refreshes the list and closes', async () => {
  revoke.mockResolvedValue(undefined);
  open();
  chooseReason();
  submit();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(revoke).toHaveBeenCalledWith({ id: 4, reason: 'Testing / QA' });
  expect(onChanged).toHaveBeenCalledTimes(1);
});

it.each([
  ['a refusal', { response: { status: 409, data: { code: 'wordpress_unavailable' } } }, "WordPress can't be reached. Try again later."],
  ['no answer', new Error('Network Error'), 'Could not confirm that the subscription was revoked. Try again.'],
  ['a proxy timeout', { response: { status: 408 } }, 'Could not confirm that the subscription was revoked. Try again.'],
])('stays open after %s so the admin can try again', async (_name, error, text) => {
  revoke.mockRejectedValueOnce(error);
  open();
  chooseReason();
  submit();
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  expect(onChanged).not.toHaveBeenCalled();

  revoke.mockResolvedValueOnce(undefined);
  submit();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});
