import { act, fireEvent, screen } from '@testing-library/react';
import { renderWrapper } from '@src/setupTest';
import * as whoami from '@src/data/whoami';
import * as hooks from '../data/hooks';
import CoursePicker from './CoursePicker';

jest.mock('../data/hooks');
jest.mock('@src/data/whoami', () => ({ useAdminCapabilities: jest.fn() }));

describe('CoursePicker', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (whoami.useAdminCapabilities as jest.Mock).mockReturnValue({ data: { isSuperuser: true } });
    (hooks.useEnrollableCourses as jest.Mock).mockReturnValue({
      data: [
        {
          courseId: 'course-v1:Org+Sub+2026',
          displayName: 'Subscription course',
          org: 'Org',
          availableModes: ['no-id-professional'],
          isPartOfSubscription: true,
          start: null,
          end: null,
        },
        {
          courseId: 'course-v1:Org+Free+2026',
          displayName: 'Free course',
          org: 'Org',
          availableModes: ['honor'],
          isPartOfSubscription: false,
          start: null,
          end: null,
        },
        {
          courseId: 'course-v1:Org+Prog+2026',
          displayName: 'Program-only course',
          org: 'Org',
          availableModes: ['honor'],
          isPartOfSubscription: true,
          isProgramOnly: true,
          start: null,
          end: null,
        },
      ],
      isFetching: false,
      isError: false,
    });
  });

  afterEach(() => jest.useRealTimers());

  const open = (hasSubscription: boolean, activeCourseIds: string[] = []) => {
    const onSelect = jest.fn();
    renderWrapper(
      <CoursePicker
        selected={null}
        onSelect={onSelect}
        activeCourseIds={activeCourseIds}
        hasSubscription={hasSubscription}
      />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'Course' }), { target: { value: 'course' } });
    act(() => { jest.runAllTimers(); });
    return onSelect;
  };

  it('greys out subscription courses for a learner without a subscription, with one grant button', () => {
    const onSelect = open(false);

    const subscription = screen.getByRole('button', { name: /Subscription course/ });
    expect(subscription).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(subscription);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.mouseOver(subscription);
    act(() => { jest.runAllTimers(); });
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'This learner has no active subscription. Grant them one first.',
    );
    expect(screen.getAllByRole('link', { name: 'Grant subscription' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Free course/ })).toBeEnabled();
  });

  it('offers subscription courses to a learner with a subscription', () => {
    const onSelect = open(true);
    fireEvent.click(screen.getByRole('button', { name: /Subscription course/ }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ courseId: 'course-v1:Org+Sub+2026' }));
    expect(screen.queryByRole('link', { name: 'Grant subscription' })).not.toBeInTheDocument();
  });

  it('says a subscription course is already enrolled, without asking for a subscription', () => {
    open(false, ['course-v1:Org+Sub+2026']);
    const subscription = screen.getByRole('button', { name: /Subscription course/ });
    expect(subscription).toBeDisabled();
    expect(subscription).toHaveTextContent('Already enrolled in this course.');
    expect(screen.queryByRole('link', { name: 'Grant subscription' })).not.toBeInTheDocument();
  });

  it('lists Program-only courses greyed out with a note', () => {
    open(false);

    const programOnly = screen.getByRole('button', { name: /Program-only course/ });
    expect(programOnly).toBeDisabled();
    expect(programOnly).toHaveTextContent('Program-only course. Enroll the learner in its program instead.');
    expect(screen.getByRole('button', { name: /Free course/ })).toBeEnabled();
  });
});
