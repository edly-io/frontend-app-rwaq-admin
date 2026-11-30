/**
 * Search-and-pick one user, for enrollment and staff modals.
 *
 * Same debounce + collapsing pattern as CoursePicker: the server has thousands
 * of users, so it searches rather than lists, and collapses to the chosen user
 * once one is picked.
 */
import { useEffect, useState } from 'react';
import {
  Button, Form, Icon, Spinner,
} from '@openedx/paragon';
import { Search } from '@openedx/paragon/icons';
import { useIntl } from '@edx/frontend-platform/i18n';
import { useAdminCapabilities } from '@src/data/whoami';
import { useUserLookup, useUsers } from '@src/modules/users/data/hooks';
import type { PickedUser } from '@src/modules/users/data/types';
import messages from '../messages';

const DEBOUNCE_MS = 300;
const MIN_QUERY = 2;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isNotFound = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status === 404;

export interface UserPickerProps {
  selected: PickedUser | null;
  onSelect: (user: PickedUser | null) => void;
  error?: string;
}

const UserPicker = ({ selected, onSelect, error }: UserPickerProps) => {
  const intl = useIntl();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const isSearchable = debounced.length >= MIN_QUERY;

  // Search by name first, fall back to email if the query looks like one
  const searchBy = debounced.includes('@') ? 'email' : 'name';

  // enabled=false when no real search term yet — prevents loading all users
  // on modal open, which would be a large request on production.
  const { data, isFetching, isError } = useUsers(
    { searchBy, searchTerm: debounced, pageSize: 10 },
    isSearchable && selected === null,
  );

  // The list shows only users tied to the admin's organizations. For an org admin, a full email that finds none
  // there is looked up on its own, so they can still enroll a learner who has no link to their orgs.
  // A platform admin's list is not scoped, so an empty list already means no such account.
  const { data: capabilities } = useAdminCapabilities();
  const listEmpty = isSearchable && !isFetching && !isError && (data?.results.length ?? 0) === 0;
  const { data: lookedUp, isFetching: isLookingUp, error: lookupError } = useUserLookup(
    debounced,
    Boolean(capabilities?.isOrgAdmin) && listEmpty && selected === null && EMAIL_PATTERN.test(debounced),
  );
  // A 404 is a plain miss. Any other failure is shown, so it is not mistaken for "no users found".
  const searchFailed = isError || (Boolean(lookupError) && !isNotFound(lookupError));

  if (selected) {
    return (
      <Form.Group>
        <Form.Label>{intl.formatMessage(messages.enrollModalUserLabel)}</Form.Label>
        <div className="rwaq-course-picker__chosen">
          <div className="rwaq-course-picker__chosen-text">
            <div className="rwaq-user-cell__name">{selected.name || selected.email}</div>
            <div className="rwaq-user-cell__meta">{selected.email}</div>
          </div>
          <Button
            variant="tertiary"
            size="sm"
            type="button"
            onClick={() => {
              onSelect(null);
              setQuery('');
              setDebounced('');
            }}
          >
            {intl.formatMessage(messages.userPickerClear)}
          </Button>
        </div>
      </Form.Group>
    );
  }

  const listed: PickedUser[] = data?.results ?? [];
  const lookedUpList: PickedUser[] = lookedUp ? [lookedUp] : [];
  const results = listed.length > 0 ? listed : lookedUpList;

  return (
    <Form.Group isInvalid={Boolean(error)}>
      <Form.Label>{intl.formatMessage(messages.enrollModalUserLabel)}</Form.Label>
      <Form.Control
        value={query}
        onChange={(event: React.ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)}
        placeholder={intl.formatMessage(messages.userPickerSearchPlaceholder)}
        trailingElement={isFetching || isLookingUp
          ? <Spinner animation="border" size="sm" screenReaderText="Searching" />
          : <Icon src={Search} />}
        autoComplete="off"
      />
      {error && <Form.Control.Feedback type="invalid">{error}</Form.Control.Feedback>}

      {searchFailed && (
        <Form.Control.Feedback type="invalid">
          {intl.formatMessage(messages.userPickerSearchError)}
        </Form.Control.Feedback>
      )}

      {isSearchable && !searchFailed && results.length === 0 && !isFetching && !isLookingUp && (
        <p className="text-muted small mt-2 mb-0">
          {intl.formatMessage(messages.userPickerNoResults, { query: debounced })}
        </p>
      )}

      {!isSearchable && !error && (
        <Form.Control.Feedback>
          {intl.formatMessage(messages.userPickerTypeToSearch)}
        </Form.Control.Feedback>
      )}

      {results.length > 0 && (
        <ul className="rwaq-course-picker__results">
          {results.map((user) => (
            <li key={user.id}>
              <button
                type="button"
                className="rwaq-course-picker__option"
                onClick={() => onSelect(user)}
              >
                <span className="rwaq-user-cell__name">{user.name || '—'}</span>
                <span className="rwaq-user-cell__meta">{user.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Form.Group>
  );
};

export default UserPicker;
