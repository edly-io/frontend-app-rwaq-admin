/**
 * UserPicker: a full email that the scoped user list does not return is looked up on its own,
 * so an org admin can enroll a learner who has no link to their organizations.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWrapper } from '@src/setupTest';
import { useAdminCapabilities } from '@src/data/whoami';
import { useUserLookup, useUsers } from '@src/modules/users/data/hooks';
import UserPicker from './UserPicker';

jest.mock('@src/data/whoami', () => ({ useAdminCapabilities: jest.fn() }));
jest.mock('@src/modules/users/data/hooks', () => ({
  useUsers: jest.fn(),
  useUserLookup: jest.fn(),
}));

const EMAIL = 'outside@example.com';

const renderPicker = (onSelect = jest.fn()) => {
  renderWrapper(<UserPicker selected={null} onSelect={onSelect} />);
  return onSelect;
};

describe('UserPicker', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAdminCapabilities as jest.Mock).mockReturnValue({ data: { role: 'org_admin', isOrgAdmin: true } });
    (useUsers as jest.Mock).mockReturnValue({ data: { results: [] }, isFetching: false, isError: false });
    (useUserLookup as jest.Mock).mockReturnValue({ data: undefined, isFetching: false, error: null });
  });

  it('offers the account found by an exact email when the list has none', async () => {
    (useUserLookup as jest.Mock).mockReturnValue({
      data: { id: 7, name: 'Outside Learner', email: EMAIL }, isFetching: false,
    });
    const onSelect = renderPicker();
    await userEvent.type(screen.getByPlaceholderText(/search/i), EMAIL);
    await waitFor(() => expect(
      (useUserLookup as jest.Mock).mock.calls.some(([email, enabled]) => email === EMAIL && enabled),
    ).toBe(true));
    await userEvent.click(await screen.findByText('Outside Learner'));
    expect(onSelect).toHaveBeenCalledWith({ id: 7, name: 'Outside Learner', email: EMAIL });
  });

  it('does not look up a partial email', async () => {
    renderPicker();
    await userEvent.type(screen.getByPlaceholderText(/search/i), 'outside@exam');
    await screen.findByText(/No users found/);
    expect((useUserLookup as jest.Mock).mock.calls.every(([, enabled]) => !enabled)).toBe(true);
  });

  it('does not look up an email for a platform admin', async () => {
    (useAdminCapabilities as jest.Mock).mockReturnValue({ data: { role: 'admin', isAdmin: true } });
    renderPicker();
    await userEvent.type(screen.getByPlaceholderText(/search/i), EMAIL);
    await screen.findByText(/No users found/);
    expect((useUserLookup as jest.Mock).mock.calls.every(([, enabled]) => !enabled)).toBe(true);
  });

  it('keeps a 404 lookup silent', async () => {
    (useUserLookup as jest.Mock).mockReturnValue({
      data: undefined, isFetching: false, error: { response: { status: 404 } },
    });
    renderPicker();
    await userEvent.type(screen.getByPlaceholderText(/search/i), EMAIL);
    await screen.findByText(/No users found/);
    expect(screen.queryByText(/Could not search users/)).toBeNull();
  });

  it('shows an error when the lookup fails for another reason', async () => {
    (useUserLookup as jest.Mock).mockReturnValue({
      data: undefined, isFetching: false, error: { response: { status: 500 } },
    });
    renderPicker();
    await userEvent.type(screen.getByPlaceholderText(/search/i), EMAIL);
    expect(await screen.findByText(/Could not search users/)).toBeTruthy();
    expect(screen.queryByText(/No users found/)).toBeNull();
  });
});
