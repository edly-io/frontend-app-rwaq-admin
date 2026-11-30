/**
 * UserPicker: a full email that the scoped user list does not return is looked up on its own,
 * so an org admin can enroll a learner who has no link to their organizations.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWrapper } from '@src/setupTest';
import { useUserLookup, useUsers } from '@src/modules/users/data/hooks';
import UserPicker from './UserPicker';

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
    (useUsers as jest.Mock).mockReturnValue({ data: { results: [] }, isFetching: false, isError: false });
    (useUserLookup as jest.Mock).mockReturnValue({ data: undefined, isFetching: false });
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
});
