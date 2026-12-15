/**
 * DashboardPage — unit tests for loading, error, and data states.
 *
 * All three React Query hooks and the direct API calls are mocked so this test
 * runs without a real QueryClient or network. MetricChart is stubbed because
 * recharts relies on window.matchMedia and ResizeObserver behaviour that differs
 * from how jsdom behaves.
 */
import {
  fireEvent, screen, waitFor, within,
} from '@testing-library/react';
import { renderWrapper } from '@src/setupTest';
import * as hooks from './data/hooks';
import * as api from './data/api';
import DashboardPage from './DashboardPage';

// ── Module mocks ──────────────────────────────────────────────────────────────

jest.mock('./data/hooks', () => ({
  analyticsQueryKeys: {
    all: ['analytics'],
    summary: (params: unknown) => ['summary', params],
    trends: (params: unknown) => ['trends', params],
    breakdowns: (params: unknown) => ['breakdowns', params],
    platformTotals: () => ['platformTotals'],
  },
  useAnalyticsSummary: jest.fn(),
  useAnalyticsTrends: jest.fn(),
  useAnalyticsBreakdowns: jest.fn(),
  useAnalyticsPlatformTotals: jest.fn(),
}));

jest.mock('./data/api', () => ({
  AnalyticsBuildingError: jest.requireActual('./data/api').AnalyticsBuildingError,
  getAnalyticsSummary: jest.fn(),
  getAnalyticsTrends: jest.fn(),
  getAnalyticsBreakdowns: jest.fn(),
  getPlatformTotals: jest.fn(),
}));

const mockSetQueryData = jest.fn();
const mockInvalidateQueries = jest.fn();
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => ({ setQueryData: mockSetQueryData, invalidateQueries: mockInvalidateQueries }),
}));

// Stub MetricChart — recharts needs matchMedia which jsdom does not provide
jest.mock('@src/components/charts/MetricChart', () => ({
  __esModule: true,
  default: ({ ariaLabel }: { ariaLabel: string }) => (
    <div data-testid="metric-chart" aria-label={ariaLabel} />
  ),
}));

// ── Fixtures ──────────────────────────────────────────────────────────────────

const mockSummary = {
  totalLearners: 1234,
  newRegistrationsThisMonth: 50,
  newRegistrationsPreviousMonth: 45,
  newRegistrationsDeltaPct: 11.1,
  totalCourses: 100,
  runningCourses: 30,
  activeEnrollments: 5678,
  activePrograms: 10,
  generatedAt: new Date().toISOString(),
  dateRangeStart: null,
  dateRangeEnd: null,
};

const mockTrends = {
  months: 12,
  granularity: 'month' as const,
  enrollments: [],
  certificates: null,
  registrations: [],
  generatedAt: new Date().toISOString(),
  dateRangeStart: null,
  dateRangeEnd: null,
};

const mockBreakdowns = {
  courseLifecycle: {
    noDates: 0, upcoming: 5, running: 30, ended: 65,
  },
  certificates: {
    totalCourses: 100,
    coursesWithCertificate: 60,
    coveragePct: 60,
    certificatesIssued: null,
    enrollmentsInCertificateCourses: null,
    issuancePct: null,
  },
  programs: {
    totalPrograms: 10,
    activePrograms: 8,
    enrollments: 500,
    completions: 100,
    completionPct: 20,
    avgCoursesPerProgram: 5,
  },
  legacyMigration: {
    legacyAccounts: 200,
    signedInAtLeastOnce: 150,
    progressPct: 75,
  },
  enrollmentModes: [{
    mode: 'honor', count: 5000, sharePct: 88,
  }],
  organizations: [],
  catalogConcentration: {
    totalEnrollments: 5678, topSharePct: 30, courses: [],
  },
  generatedAt: new Date().toISOString(),
  dateRangeStart: null,
  dateRangeEnd: null,
};

const mockPlatformTotals = {
  totalUsers: 2676992,
  totalEnrollments: 5597514,
  totalUnenrollments: 266822,
  enrolledBeforeEnd: 4004094,
  enrolledAfterEnd: 1580312,
  averageEnrollmentsEndedCourses: 5919,
  averageCompletionsEndedCourses: 487.5,
  averageCoursesPerActiveLearner: 2.25,
  completionPct: 22.3,
  generatedAt: new Date().toISOString(),
};

const loadingQuery = {
  isLoading: true, isError: false, data: undefined, error: undefined, refetch: jest.fn(),
};
const errorQuery = {
  isLoading: false, isError: true, data: undefined, error: new Error('API error'), refetch: jest.fn(),
};

// ── Helpers ───────────────────────────────────────────────────────────────────

const setLoadingState = () => {
  (hooks.useAnalyticsSummary as jest.Mock).mockReturnValue(loadingQuery);
  (hooks.useAnalyticsTrends as jest.Mock).mockReturnValue(loadingQuery);
  (hooks.useAnalyticsBreakdowns as jest.Mock).mockReturnValue(loadingQuery);
  (hooks.useAnalyticsPlatformTotals as jest.Mock).mockReturnValue(loadingQuery);
};

const setErrorState = () => {
  (hooks.useAnalyticsSummary as jest.Mock).mockReturnValue(errorQuery);
  (hooks.useAnalyticsTrends as jest.Mock).mockReturnValue(errorQuery);
  (hooks.useAnalyticsBreakdowns as jest.Mock).mockReturnValue(errorQuery);
  (hooks.useAnalyticsPlatformTotals as jest.Mock).mockReturnValue(errorQuery);
};

const setDataState = () => {
  (hooks.useAnalyticsSummary as jest.Mock).mockReturnValue({
    isLoading: false, isError: false, data: mockSummary, error: null, refetch: jest.fn(),
  });
  (hooks.useAnalyticsTrends as jest.Mock).mockReturnValue({
    isLoading: false, isError: false, data: mockTrends, error: null, refetch: jest.fn(),
  });
  (hooks.useAnalyticsBreakdowns as jest.Mock).mockReturnValue({
    isLoading: false, isError: false, data: mockBreakdowns, error: null, refetch: jest.fn(),
  });
  (hooks.useAnalyticsPlatformTotals as jest.Mock).mockReturnValue({
    isLoading: false, isError: false, data: mockPlatformTotals, error: null, refetch: jest.fn(),
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockSetQueryData.mockClear();
  mockInvalidateQueries.mockClear();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('DashboardPage — loading state', () => {
  it('shows loading skeletons while data is loading', () => {
    setLoadingState();
    renderWrapper(<DashboardPage />);
    // KpiCards render aria-busy="true" wrappers around their skeleton values
    const busyElements = document.querySelectorAll('[aria-busy="true"]');
    expect(busyElements.length).toBeGreaterThan(0);
  });

  it('renders the page title regardless of loading state', () => {
    setLoadingState();
    renderWrapper(<DashboardPage />);
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });
});

describe('DashboardPage — error state (all three queries failing)', () => {
  it('renders the error fallback component when all queries fail', () => {
    setErrorState();
    renderWrapper(<DashboardPage />);
    // ErrorState renders "Could not load analytics" heading
    expect(screen.getByText('Could not load analytics')).toBeInTheDocument();
  });

  it('does not render KPI values in the all-error state', () => {
    setErrorState();
    renderWrapper(<DashboardPage />);
    expect(screen.queryByText('1,234')).not.toBeInTheDocument();
  });
});

describe('DashboardPage — data state', () => {
  it('renders the totalLearners KPI value', () => {
    setDataState();
    renderWrapper(<DashboardPage />);
    expect(screen.getByText('1,234')).toBeInTheDocument();
  });

  it('renders the runningCourses KPI value', () => {
    setDataState();
    renderWrapper(<DashboardPage />);
    expect(screen.getByText('30')).toBeInTheDocument();
  });

  it('renders the activeEnrollments KPI value', () => {
    setDataState();
    renderWrapper(<DashboardPage />);
    expect(screen.getByText('5,678')).toBeInTheDocument();
  });

  it('renders the activePrograms KPI value', () => {
    setDataState();
    renderWrapper(<DashboardPage />);
    expect(screen.getByText('10')).toBeInTheDocument();
  });
});

describe('DashboardPage — registrations KPI in date-range mode', () => {
  it('shows newRegistrationsThisMonth as the registrations KPI when a date range is active', () => {
    // Regression: the page previously read summary?.newRegistrationsInRange which
    // does not exist on the wire — the backend always uses new_registrations_this_month
    // (camelCase: newRegistrationsThisMonth) for both all-time and date-range modes.
    // In date-range mode the backend populates it with the in-range count.
    // If the wrong field is read, the KPI shows '—' instead of the actual number.
    const summaryWithRange = {
      ...mockSummary,
      newRegistrationsThisMonth: 42, // in-range count in date-range mode
    };
    (hooks.useAnalyticsSummary as jest.Mock).mockReturnValue({
      isLoading: false, isError: false, data: summaryWithRange, error: null, refetch: jest.fn(),
    });
    (hooks.useAnalyticsTrends as jest.Mock).mockReturnValue({
      isLoading: false, isError: false, data: mockTrends, error: null, refetch: jest.fn(),
    });
    (hooks.useAnalyticsBreakdowns as jest.Mock).mockReturnValue({
      isLoading: false, isError: false, data: mockBreakdowns, error: null, refetch: jest.fn(),
    });

    renderWrapper(<DashboardPage />);
    // The registrations KPI must show 42, not '—'
    expect(screen.getByText('42')).toBeInTheDocument();
  });
});

describe('DashboardPage — date-range transition skeletons', () => {
  it('shows loading skeletons when isFetching and isPlaceholderData are true (keepPreviousData transition)', () => {
    // Simulate the state React Query enters during a date-range change:
    // keepPreviousData keeps status='success' and isLoading=false, but
    // isFetching=true and isPlaceholderData=true while the new fetch runs.
    // The page must show skeletons rather than stale data in this state.
    const placeholderQuery = {
      isLoading: false,
      isError: false,
      isFetching: true,
      isPlaceholderData: true,
      data: mockSummary,
      error: null,
      refetch: jest.fn(),
    };
    (hooks.useAnalyticsSummary as jest.Mock).mockReturnValue(placeholderQuery);
    (hooks.useAnalyticsTrends as jest.Mock).mockReturnValue({
      ...placeholderQuery, data: mockTrends,
    });
    (hooks.useAnalyticsBreakdowns as jest.Mock).mockReturnValue({
      ...placeholderQuery, data: mockBreakdowns,
    });

    renderWrapper(<DashboardPage />);
    // KpiCards render aria-busy="true" wrappers when their loading prop is true
    const busyElements = document.querySelectorAll('[aria-busy="true"]');
    expect(busyElements.length).toBeGreaterThan(0);
    // The stale KPI value must NOT be shown while transitioning
    expect(screen.queryByText('1,234')).not.toBeInTheDocument();
  });
});

describe('DashboardPage — handleRefresh', () => {
  it('calls all three API functions with forceRefresh: true when Refresh is clicked', async () => {
    setDataState();
    const freshSummary = { ...mockSummary, totalLearners: 9999 };
    const freshTrends = { ...mockTrends };
    const freshBreakdowns = { ...mockBreakdowns };
    (api.getAnalyticsSummary as jest.Mock).mockResolvedValue(freshSummary);
    (api.getAnalyticsTrends as jest.Mock).mockResolvedValue(freshTrends);
    (api.getAnalyticsBreakdowns as jest.Mock).mockResolvedValue(freshBreakdowns);
    (api.getPlatformTotals as jest.Mock).mockResolvedValue(mockPlatformTotals);

    renderWrapper(<DashboardPage />);
    fireEvent.click(screen.getByRole('button', { name: /refresh dashboard/i }));

    await waitFor(() => {
      expect(api.getAnalyticsSummary).toHaveBeenCalledWith(
        expect.objectContaining({ forceRefresh: true }),
      );
      expect(api.getAnalyticsTrends).toHaveBeenCalledWith(
        expect.objectContaining({ forceRefresh: true }),
      );
      expect(api.getAnalyticsBreakdowns).toHaveBeenCalledWith(
        expect.objectContaining({ forceRefresh: true }),
      );
      expect(api.getPlatformTotals).toHaveBeenCalledWith({ forceRefresh: true });
    });
  });

  it('calls queryClient.setQueryData four times after a successful refresh', async () => {
    setDataState();
    (api.getAnalyticsSummary as jest.Mock).mockResolvedValue(mockSummary);
    (api.getAnalyticsTrends as jest.Mock).mockResolvedValue(mockTrends);
    (api.getAnalyticsBreakdowns as jest.Mock).mockResolvedValue(mockBreakdowns);
    (api.getPlatformTotals as jest.Mock).mockResolvedValue(mockPlatformTotals);

    renderWrapper(<DashboardPage />);
    fireEvent.click(screen.getByRole('button', { name: /refresh dashboard/i }));

    await waitFor(() => {
      expect(mockSetQueryData).toHaveBeenCalledTimes(4);
    });
  });

  it('shows a danger alert when the refresh API call fails', async () => {
    setDataState();
    (api.getAnalyticsSummary as jest.Mock).mockRejectedValue(new Error('network error'));
    (api.getAnalyticsTrends as jest.Mock).mockResolvedValue(mockTrends);
    (api.getAnalyticsBreakdowns as jest.Mock).mockResolvedValue(mockBreakdowns);
    (api.getPlatformTotals as jest.Mock).mockResolvedValue(mockPlatformTotals);

    renderWrapper(<DashboardPage />);
    fireEvent.click(screen.getByRole('button', { name: /refresh dashboard/i }));

    // After the Promise.all rejects, the error banner must appear
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    // setQueryData must NOT have been called on a failed refresh
    expect(mockSetQueryData).not.toHaveBeenCalled();
  });

  it('disables the refresh button while a refresh is in flight', async () => {
    setDataState();
    // Use a controlled deferred so we can resolve it at teardown and avoid
    // act() warnings from unmounting while state updates are still pending.
    let resolvePending!: (v: unknown) => void;
    const pending = new Promise((res) => { resolvePending = res; });
    (api.getAnalyticsSummary as jest.Mock).mockReturnValue(pending);
    (api.getAnalyticsTrends as jest.Mock).mockReturnValue(pending);
    (api.getAnalyticsBreakdowns as jest.Mock).mockReturnValue(pending);

    renderWrapper(<DashboardPage />);
    const btn = screen.getByRole('button', { name: /refresh dashboard/i });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(btn).toBeDisabled();
    });

    // Flush the pending promise so the component can settle before unmount.
    resolvePending(mockSummary);
  });

  it('does not make a second API call when the refresh button is double-clicked', async () => {
    setDataState();
    // Controlled deferred — resolves cleanly at teardown.
    let resolvePending!: (v: unknown) => void;
    const pending = new Promise((res) => { resolvePending = res; });
    (api.getAnalyticsSummary as jest.Mock).mockReturnValue(pending);
    (api.getAnalyticsTrends as jest.Mock).mockReturnValue(pending);
    (api.getAnalyticsBreakdowns as jest.Mock).mockReturnValue(pending);

    renderWrapper(<DashboardPage />);
    const btn = screen.getByRole('button', { name: /refresh dashboard/i });
    fireEvent.click(btn);
    fireEvent.click(btn);

    // Only one call per endpoint despite two button clicks
    expect(api.getAnalyticsSummary).toHaveBeenCalledTimes(1);
    expect(api.getAnalyticsTrends).toHaveBeenCalledTimes(1);
    expect(api.getAnalyticsBreakdowns).toHaveBeenCalledTimes(1);

    resolvePending(mockSummary);
  });
});

describe('DashboardPage — platform totals', () => {
  it('renders every all-time figure', () => {
    setDataState();
    renderWrapper(<DashboardPage />);
    expect(screen.getByRole('heading', { name: 'Users' })).toBeInTheDocument();
    expect(screen.getByText('2,676,992')).toBeInTheDocument();
    expect(screen.getByText('4,004,094')).toBeInTheDocument();
    expect(screen.getByText('1,580,312')).toBeInTheDocument();
    expect(screen.getByText('5,919')).toBeInTheDocument();
    expect(screen.getByText('487.5')).toBeInTheDocument();
    expect(screen.getByText('5,597,514')).toBeInTheDocument();
    expect(screen.getByText('266,822')).toBeInTheDocument();
    expect(screen.getByText('22.3%')).toBeInTheDocument();
    expect(screen.getByText('2.25')).toBeInTheDocument();
  });

  it('requests the totals without the date range or org', () => {
    setDataState();
    renderWrapper(<DashboardPage />);
    expect(hooks.useAnalyticsPlatformTotals).toHaveBeenCalledWith();
  });

  it('shows Not available for every figure when the totals request fails', () => {
    setDataState();
    (hooks.useAnalyticsPlatformTotals as jest.Mock).mockReturnValue(errorQuery);
    renderWrapper(<DashboardPage />);
    [
      'Total number of users',
      'Total enrollments before the course end date',
      'Total enrollments after the course end date',
      'Total course enrollments',
      'Total course unenrollments',
      'Average enrollments per ended course',
      'Average completions per ended course',
      'Average completion percentage (courses with certificates)',
      'Average courses per active learner',
    ].forEach((label) => {
      const row = screen.getByText(label).closest('tr') as HTMLElement;
      expect(row).toHaveTextContent('Not available');
    });
  });
});

describe('DashboardPage — platform totals divider', () => {
  it('separates the all-time card from the date-filtered figures', () => {
    setDataState();
    renderWrapper(<DashboardPage />);
    expect(screen.getByRole('separator', { name: 'All-time figures, not affected by the date range' }))
      .toHaveTextContent('All-time figures, not affected by the date range');
  });
});

describe('DashboardPage — platform totals tooltips', () => {
  it('lists the rows in the agreed order, each with its own explanation', () => {
    setDataState();
    renderWrapper(<DashboardPage />);
    const rows = screen.getAllByRole('row').slice(1).filter((row) => within(row).queryByText(/^(Total|Average)/));
    const labels = rows.map((row) => within(row).getAllByText(/^(Total|Average)/)[0]);
    expect(labels.map((label) => label.textContent)).toEqual([
      'Total number of users',
      'Total enrollments before the course end date',
      'Total enrollments after the course end date',
      'Total course unenrollments',
      'Total course enrollments',
      'Average enrollments per ended course',
      'Average completions per ended course',
      'Average completion percentage (courses with certificates)',
      'Average courses per active learner',
    ]);
    const explanations = labels.map((label) => {
      fireEvent.mouseEnter(label);
      const text = screen.getByRole('tooltip').textContent;
      fireEvent.mouseLeave(label);
      return text;
    });
    expect(new Set(explanations).size).toBe(9);
  });
});

describe('DashboardPage — platform totals CSV', () => {
  it('downloads the raw figures as a CSV', async () => {
    setDataState();
    const createObjectURL = jest.fn(() => 'blob:totals');
    Object.assign(URL, { createObjectURL, revokeObjectURL: jest.fn() });
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderWrapper(<DashboardPage />);

    fireEvent.click(screen.getByRole('button', { name: /download csv/i }));

    expect(click).toHaveBeenCalled();
    expect(click.mock.contexts[0]).toHaveProperty('download', expect.stringMatching(/^users_.*\.csv$/));
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blob);
    });
    expect(text).toContain('Total number of users,2676992');
    expect(text).toContain('Total enrollments before the course end date,4004094');
    expect(text).toContain('Average completions per ended course,487.5');
    expect(text).toContain('Total course unenrollments,266822');
    expect(text).toContain('Average courses per active learner,2.25');
    click.mockRestore();
  });

  it('disables the download while the totals are unavailable', () => {
    setDataState();
    (hooks.useAnalyticsPlatformTotals as jest.Mock).mockReturnValue(errorQuery);
    renderWrapper(<DashboardPage />);
    expect(screen.getByRole('button', { name: /download csv/i })).toBeDisabled();
  });
});

describe('DashboardPage — figures still being prepared (EDLYCSRWAQ-403)', () => {
  it('shows the preparing note while a query is waiting for the first stored result', () => {
    setLoadingState();
    (hooks.useAnalyticsSummary as jest.Mock).mockReturnValue({
      ...loadingQuery, failureReason: new api.AnalyticsBuildingError(30),
    });
    renderWrapper(<DashboardPage />);
    expect(screen.getByText(/Preparing figures/)).toBeInTheDocument();
  });

  it('shows a still-preparing note with a retry, not an error, once the waiting has run out', () => {
    setDataState();
    const waiting = new api.AnalyticsBuildingError(30);
    const building = { ...errorQuery, error: waiting, failureReason: waiting };
    (hooks.useAnalyticsSummary as jest.Mock).mockReturnValue(building);
    (hooks.useAnalyticsTrends as jest.Mock).mockReturnValue(building);
    (hooks.useAnalyticsBreakdowns as jest.Mock).mockReturnValue(building);
    renderWrapper(<DashboardPage />);
    expect(screen.getByText(/still being prepared/)).toBeInTheDocument();
    expect(screen.queryByText(/Preparing figures/)).not.toBeInTheDocument();
    expect(screen.queryByText('Could not load analytics')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['analytics'] });
  });

  it('still shows the error for a real failure', () => {
    setDataState();
    (hooks.useAnalyticsSummary as jest.Mock).mockReturnValue({ ...errorQuery, error: new Error('boom') });
    renderWrapper(<DashboardPage />);
    expect(screen.getByText('Could not load analytics')).toBeInTheDocument();
    expect(screen.queryByText(/still being prepared/)).not.toBeInTheDocument();
  });

  it('does not show the preparing note for an ordinary loading state', () => {
    setLoadingState();
    renderWrapper(<DashboardPage />);
    expect(screen.queryByText(/Preparing figures/)).not.toBeInTheDocument();
  });

  it('a refresh that meets a 202 asks the queries again instead of showing an error', async () => {
    setDataState();
    (api.getAnalyticsSummary as jest.Mock).mockRejectedValue(new api.AnalyticsBuildingError(30));
    (api.getAnalyticsTrends as jest.Mock).mockResolvedValue(mockTrends);
    (api.getAnalyticsBreakdowns as jest.Mock).mockResolvedValue(mockBreakdowns);
    (api.getPlatformTotals as jest.Mock).mockResolvedValue(mockPlatformTotals);

    renderWrapper(<DashboardPage />);
    fireEvent.click(screen.getByRole('button', { name: /refresh dashboard/i }));

    await waitFor(() => expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['analytics'] }));
    expect(screen.queryByText('Could not load analytics')).not.toBeInTheDocument();
  });
});
