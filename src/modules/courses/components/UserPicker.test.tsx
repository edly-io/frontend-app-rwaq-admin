/** UserPicker: for subscription content, learners without an active subscription are greyed out. */
import {
  act, fireEvent, screen,
} from '@testing-library/react';
import { renderWrapper } from '@src/setupTest';
import * as whoami from '@src/data/whoami';
import * as hooks from '@src/modules/users/data/hooks';
import UserPicker from './UserPicker';

jest.mock('@src/data/whoami', () => ({ useAdminCapabilities: jest.fn() }));
jest.mock('@src/modules/users/data/hooks', () => ({ useUsers: jest.fn() }));

const subscribed = {
  id: 1, name: 'Sara', email: 'sara@example.com', subscriptionEndsAt: '2027-01-01T00:00:00Z',
};
const unsubscribed = {
  id: 2, name: 'Omar', email: 'omar@example.com', subscriptionEndsAt: null,
};
const another = {
  id: 3, name: 'Huda', email: 'huda@example.com', subscriptionEndsAt: null,
};
const TOOLTIP = 'This learner has no active subscription. Grant them one first.';

const search = (props: { requiresSubscription?: boolean }, results: unknown[]) => {
  (hooks.useUsers as jest.Mock).mockReturnValue({ data: { results }, isFetching: false, isError: false });
  const onSelect = jest.fn();
  renderWrapper(<UserPicker selected={null} onSelect={onSelect} {...props} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'example' } });
  act(() => { jest.runAllTimers(); });
  return onSelect;
};

beforeEach(() => {
  jest.useFakeTimers();
  (whoami.useAdminCapabilities as jest.Mock).mockReturnValue({ data: { isSuperuser: true } });
});
afterEach(() => jest.useRealTimers());

describe('UserPicker', () => {
  it('greys out learners without a subscription and says why', () => {
    const onSelect = search({ requiresSubscription: true }, [subscribed, unsubscribed]);

    const blocked = screen.getByRole('button', { name: /Omar/ });
    expect(blocked).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(blocked);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.mouseOver(blocked);
    act(() => { jest.runAllTimers(); });
    expect(screen.getByRole('tooltip')).toHaveTextContent(TOOLTIP);

    fireEvent.click(screen.getByRole('button', { name: /Sara/ }));
    expect(onSelect).toHaveBeenCalledWith(subscribed);
  });

  it('has one grant button under the results, with no learner in the link', () => {
    search({ requiresSubscription: true }, [subscribed, unsubscribed, another]);
    const links = screen.getAllByRole('link', { name: 'Grant subscription' });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/payments?tab=subscriptions');
    fireEvent.click(links[0]);
    expect(window.history.state.usr).toEqual({ openGrant: true });
  });

  it('has no grant button when every learner found has a subscription', () => {
    search({ requiresSubscription: true }, [subscribed]);
    expect(screen.queryByRole('link', { name: 'Grant subscription' })).not.toBeInTheDocument();
  });

  it('hides the grant button from an admin who cannot open Payments', () => {
    (whoami.useAdminCapabilities as jest.Mock).mockReturnValue({ data: { isSuperuser: false } });
    search({ requiresSubscription: true }, [unsubscribed]);
    expect(screen.getByRole('button', { name: /Omar/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('link', { name: 'Grant subscription' })).not.toBeInTheDocument();
  });

  it('lets anyone be picked when no subscription is needed, as in Add staff', () => {
    const onSelect = search({}, [unsubscribed]);
    fireEvent.click(screen.getByRole('button', { name: /Omar/ }));
    expect(onSelect).toHaveBeenCalledWith(unsubscribed);
    expect(screen.queryByRole('link', { name: 'Grant subscription' })).not.toBeInTheDocument();
  });
});
