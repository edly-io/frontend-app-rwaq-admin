/**
 * Grant dialog: loading the packages, the batches of ten, when a run stops, and what "Try again" sends.
 */
import {
  act, fireEvent, screen, waitFor, within,
} from '@testing-library/react';
import { renderWrapper } from '@src/setupTest';
import * as hooks from '../data/hooks';
import type { GrantPayload } from '../data/types';
import GrantSubscriptionModal from './GrantSubscriptionModal';

jest.mock('../data/hooks', () => ({
  useSubscriptionPackages: jest.fn(),
  useGrantSubscriptions: jest.fn(),
}));
jest.mock('@edx/frontend-platform/logging', () => ({ logError: jest.fn() }));

const PACKAGES = [
  {
    packageId: 811, name: 'Rwaq monthly', plan: 'monthly', price: '48.00', currency: 'SAR',
  },
  {
    packageId: 812, name: 'Rwaq yearly', plan: 'yearly', price: '480.00', currency: 'SAR',
  },
];
const grant = jest.fn();
const refetch = jest.fn();
const onClose = jest.fn();
const onChanged = jest.fn();

const result = (email: string, changes: object = {}) => ({
  email,
  username: email.split('@')[0],
  status: 'granted',
  code: null,
  recovered: false,
  missingInLms: false,
  plan: 'yearly',
  startsAt: '2026-12-24T10:00:00Z',
  endsAt: '2027-12-24T10:00:00Z',
  ...changes,
});
const refusal = (status: number, code?: string) => ({ response: { status, data: { code, detail: 'For the logs' } } });
const emailsOf = (call: number): string[] => grant.mock.calls[call][0].emails.split(',');
const list = (count: number) => Array.from({ length: count }, (_item, index) => `user${index}@example.com`);
/** The emails listed under a result heading such as "Granted (2)". */
const group = (title: string) => within(screen.getByRole('list', { name: title }))
  .getAllByRole('listitem').map((item) => item.querySelector('bdi')?.textContent);

const mockPackages = (changes: object = {}) => (hooks.useSubscriptionPackages as jest.Mock).mockReturnValue({
  data: PACKAGES, isLoading: false, isError: false, isFetching: false, refetch, ...changes,
});

const fill = (emails: string[], packageId = '812') => {
  fireEvent.change(screen.getByLabelText('Package'), { target: { value: packageId } });
  fireEvent.change(screen.getByLabelText('Learner emails'), { target: { value: emails.join('\n') } });
  fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' Sponsored ' } });
};
const open = () => renderWrapper(<GrantSubscriptionModal onClose={onClose} onChanged={onChanged} />);
const submit = (name = 'Grant') => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  jest.resetAllMocks();
  mockPackages();
  (hooks.useGrantSubscriptions as jest.Mock).mockReturnValue({ mutateAsync: grant });
  grant.mockImplementation(async ({ emails }: GrantPayload) => emails.split(',').map((email) => result(email)));
});

describe('the form', () => {
  it('lists the packages with their plan and price, none chosen', () => {
    open();
    expect(screen.getByLabelText('Package')).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Rwaq yearly, Yearly, 480.00 SAR' })).toBeInTheDocument();
  });

  it('shows that packages are loading, and that none is published', () => {
    mockPackages({ data: undefined, isLoading: true });
    const { unmount } = open();
    expect(screen.getByText('Loading packages…')).toBeInTheDocument();
    unmount();
    mockPackages({ data: [] });
    open();
    expect(screen.getByText('No subscription package is published on WordPress.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Grant' })).toBeDisabled();
  });

  it('says why the packages could not be loaded and offers to load them again', () => {
    mockPackages({ data: undefined, isError: true, error: refusal(409, 'subscriptions_disabled') });
    open();
    expect(screen.getByText('Subscriptions are switched off on WordPress.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load again' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('needs a package, an email and a reason', () => {
    open();
    fill(['a@example.com']);
    expect(screen.getByRole('button', { name: 'Grant' })).toBeEnabled();
    ([['Package', '812'], ['Learner emails', 'a@example.com'], ['Reason', 'Sponsored']]).forEach(([label, value]) => {
      fireEvent.change(screen.getByLabelText(label), { target: { value: '' } });
      expect(screen.getByRole('button', { name: 'Grant' })).toBeDisabled();
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    });
  });

  it('names badly formed addresses and keeps Grant off until they are fixed', () => {
    open();
    fill(['ali@example.com', 'sara@gmail', 'bad@']);
    expect(screen.getByText('sara@gmail, bad@')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Grant' })).toBeDisabled();
    fill(['ali@example.com', 'sara@gmail.com']);
    expect(screen.queryByText(/Not a valid email/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Grant' })).toBeEnabled();
  });

  it('counts an address once whatever its case, and takes at most 50', () => {
    open();
    fill([...list(49), 'USER0@example.com', 'last@example.com']);
    expect(screen.getByText('50 of 50')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Grant' })).toBeEnabled();
    fill(list(51));
    expect(screen.getByText('Grant a subscription to at most 50 learners at a time.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Grant' })).toBeDisabled();
  });
});

describe('a run', () => {
  it('splits addresses on the Arabic comma and semicolon too', async () => {
    open();
    fill(['a@example.com، b@example.com؛c@example.com']);
    submit();
    await waitFor(() => expect(grant).toHaveBeenCalledTimes(1));
    expect(emailsOf(0)).toEqual(['a@example.com', 'b@example.com', 'c@example.com']);
  });

  it('removes invisible direction marks from addresses', async () => {
    open();
    fill(['\u200Fa@example.com\u200E', '\u2067b@example.com\u2069']);
    submit();
    await waitFor(() => expect(grant).toHaveBeenCalledTimes(1));
    expect(emailsOf(0)).toEqual(['a@example.com', 'b@example.com']);
  });

  it('sends ten at a time and refreshes the list once', async () => {
    open();
    fill(list(23));
    submit();
    await screen.findByText('Granted (23)');
    expect(grant).toHaveBeenCalledTimes(3);
    expect(grant.mock.calls[0][0]).toEqual({
      packageId: 812, emails: list(10).join(','), reason: 'Sponsored',
    });
    expect(emailsOf(2)).toEqual(list(23).slice(20));
    expect(onChanged).toHaveBeenCalledTimes(1);
    submit('Done');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('words every kind of result', async () => {
    grant.mockResolvedValue([
      result('new@example.com'),
      result('back@example.com', { recovered: true }),
      result('live@example.com', { status: 'already_subscribed', plan: null }),
      result('lost@example.com', {
        status: 'already_subscribed', missingInLms: true, plan: null, endsAt: null,
      }),
      result('none@example.com', { status: 'failed', code: 'no_account' }),
      result('sync@example.com', { status: 'failed', code: 'out_of_sync' }),
      result('odd@example.com', { status: 'failed', code: 'grant_ended' }),
    ]);
    open();
    fill(['new', 'back', 'live', 'lost', 'none', 'sync', 'odd'].map((name) => `${name}@example.com`));
    submit();
    await screen.findByText('Granted (2)');
    expect(screen.getByText('Yearly, ends Dec 24, 2027, 10:00 (UTC)')).toBeInTheDocument();
    expect(screen.getByText(/Completed from an earlier attempt/)).toBeInTheDocument();
    expect(group('Already subscribed (2)')).toEqual(['live@example.com', 'lost@example.com']);
    expect(screen.getByText('Ends Dec 24, 2027, 10:00 (UTC)')).toBeInTheDocument();
    expect(screen.getByText(
      'Already subscribed on WordPress, but the LMS has no live subscription. Check that the order reached the LMS.',
    )).toBeInTheDocument();
    expect(screen.getByText('No LMS account has this email.')).toBeInTheDocument();
    expect(screen.getByText('This grant is live on WordPress but not on the LMS. Contact support.')).toBeInTheDocument();
    expect(screen.getByText('WordPress refused this learner (grant_ended).')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('stops when a learner is not confirmed, and Try again sends only the open emails', async () => {
    const all = list(25);
    grant.mockImplementationOnce(async () => all.slice(0, 10).map((email, index) => (
      result(email, index === 3 ? { status: 'unknown', plan: null, endsAt: null } : {})
    )));
    open();
    fill(all);
    submit();
    await screen.findByText('Granted (9)');
    expect(grant).toHaveBeenCalledTimes(1);
    expect(group('Not confirmed (1)')).toEqual([all[3]]);
    expect(group('Not sent (15)')).toEqual(all.slice(10));

    submit('Try again');
    await screen.findByText('Granted (25)');
    expect([...emailsOf(1), ...emailsOf(2)]).toEqual([all[3], ...all.slice(10)]);
    expect(screen.queryByText(/Not confirmed|Not sent/)).not.toBeInTheDocument();
  });

  it.each([
    ['no answer', new Error('Network Error')],
    ['a gateway timeout', refusal(504)],
  ])('takes the request as not confirmed after %s', async (_name, error) => {
    grant.mockRejectedValueOnce(error);
    open();
    fill(list(12));
    submit();
    await screen.findByText('Not confirmed (10)');
    expect(group('Not sent (2)')).toEqual(list(12).slice(10));
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('keeps an email not confirmed when trying it again is refused', async () => {
    grant.mockRejectedValueOnce(new Error('Network Error')).mockRejectedValueOnce(refusal(409, 'wordpress_unavailable'));
    open();
    fill(list(12));
    submit();
    await screen.findByText('Not confirmed (10)');
    submit('Try again');
    // The refusal is shown once the retry has ended.
    await screen.findByText("WordPress can't be reached. Try again later.");
    expect(screen.getByText('Not confirmed (10)')).toBeInTheDocument();
    expect(group('Not sent (2)')).toEqual(list(12).slice(10));
  });

  it('keeps the earlier results when a later request is refused', async () => {
    grant.mockImplementationOnce(async () => list(10).map((email) => result(email)));
    grant.mockRejectedValueOnce(refusal(409, 'package_not_available'));
    open();
    fill(list(25));
    submit();
    await screen.findByText('Granted (10)');
    expect(screen.getByText('This package is no longer available. Choose another one and try again.')).toBeInTheDocument();
    expect(group('Not sent (15)')).toEqual(list(25).slice(10));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('Package'), { target: { value: '811' } });
    submit('Try again');
    await screen.findByText('Granted (25)');
    expect(grant.mock.calls[2][0].packageId).toBe(811);
  });

  it('does not refresh the list when the first request is refused', async () => {
    grant.mockRejectedValueOnce(refusal(409, 'wordpress_unavailable'));
    open();
    fill(list(12));
    submit();
    await screen.findByText('Not sent (12)');
    expect(screen.getByText("WordPress can't be reached. Try again later.")).toBeInTheDocument();
    expect(refetch).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('warns before closing during a run, and closing stops the rest', async () => {
    let finish: (value: unknown) => void = () => {};
    grant.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const { unmount } = open();
    fill(list(12));
    submit();
    expect(screen.getByRole('status')).toHaveTextContent('0 of 12 learners processed');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => { finish(list(10).map((email) => result(email))); });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(grant).toHaveBeenCalledTimes(1);
  });
});
