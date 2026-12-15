/**
 * DashboardPage — platform analytics for Global Staff.
 *
 * Built to the approved Phase 1 wireframe on the existing primitives: KpiCard,
 * MetricChart, and the card and table styles the users and organizations
 * screens already use. Nothing new visually, so both themes come for free.
 *
 * Four independent queries, matching the backend's split by cost — the KPI row
 * paints as soon as the cheap counts land instead of waiting on the aggregates.
 * Each band degrades on its own: a failed trends call leaves the KPI row and
 * the breakdowns intact. Platform totals are all-time and ignore the date range.
 *
 * Two conventions worth keeping if this page grows:
 *   - A metric we cannot read renders "Not available", never 0. Confusing
 *     "no data" with "zero" is how a dashboard starts lying.
 *   - Every figure is stamped with the backend's generatedAt, because these
 *     numbers are cached and pretending otherwise would be dishonest.
 */
import {
  useEffect, useMemo, useRef, useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Alert, Button, Icon, Skeleton,
} from '@openedx/paragon';
import { Refresh } from '@openedx/paragon/icons';
import { useIntl } from '@edx/frontend-platform/i18n';
import DownloadButton, { saveBlob } from '@src/components/DownloadButton';
import ErrorState from '@src/components/ErrorState';
import { csvDownloadMessages, errorStateMessages } from '@src/components/messages';
import { getErrorStatus } from '@src/data/httpError';
import InfoTooltip from '@src/components/InfoTooltip';
import KpiCard from '@src/components/KpiCard';
import MetricChart from '@src/components/charts/MetricChart';
import type { ChartDataPoint, ChartType } from '@src/components/charts/MetricChart';
import modeLabel from '@src/modules/users/modeLabel';
import DateRangePicker from './components/DateRangePicker';
import MiniTable from './components/MiniTable';
import StatTile from './components/StatTile';
import {
  analyticsQueryKeys,
  useAnalyticsBreakdowns,
  useAnalyticsPlatformTotals,
  useAnalyticsSummary,
  useAnalyticsTrends,
} from './data/hooks';
import {
  AnalyticsBuildingError,
  getAnalyticsBreakdowns,
  getAnalyticsSummary,
  getAnalyticsTrends,
  getPlatformTotals,
} from './data/api';
import type {
  AnalyticsBreakdowns, AnalyticsParams, OrganizationRow, TopCourse, TrendPoint,
} from './data/types';
import messages from './messages';

const TREND_MONTHS = 12;
const CHART_HEIGHT = 190;

/** "2026-08-28T09:14:00Z" → "Just now" / "3 min ago" / "1 hr ago" */
const formatRelativeTime = (isoString: string, intl: ReturnType<typeof useIntl>): string => {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) { return intl.formatMessage(messages.relativeJustNow); }
  if (diffMin < 60) { return intl.formatMessage(messages.relativeMinutes, { count: diffMin }); }
  return intl.formatMessage(messages.relativeHours, { count: Math.floor(diffMin / 60) });
};

/** "2026-08" → "Aug" or "2026-08-15" → "Aug 15" for compact bar-chart axis labels. */
const formatPeriod = (period: string, locale: string, granularity: 'month' | 'day' = 'month'): string => {
  const parts = period.split('-').map(Number);
  if (granularity === 'day') {
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  }
  const date = new Date(parts[0], parts[1] - 1, 1);
  return date.toLocaleDateString(locale, { month: 'short' });
};

/** Reshape a series for MetricChart, which keys on `name` plus a series key. */
const toChartData = (
  points: TrendPoint[],
  seriesKey: string,
  locale: string,
  granularity: 'month' | 'day' = 'month',
): ChartDataPoint[] => points.map((point) => ({
  name: formatPeriod(point.period, locale, granularity),
  [seriesKey]: point.value,
}));

/** Thousands separators, so a five-figure count is legible at a glance. */
const formatCount = (value: number | null | undefined): string => (
  value === null || value === undefined ? '—' : value.toLocaleString()
);

const formatPercent = (value: number | null): string | null => (
  value === null || value === undefined ? null : `${value}%`
);

/** One CSV cell, quoted when it holds a comma, a quote or a line break. */
const csvCell = (value: string | number | null | undefined): string => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const DashboardPage = () => {
  const intl = useIntl();

  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Ref guard: React state updates are asynchronous, so a second click that
  // arrives before the first re-render still sees isRefreshing===false.
  // The ref is synchronously up-to-date and prevents a double-fetch.
  const refreshInFlight = useRef(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  // ── Date range — internal state only, never written to the URL ───────────────
  const [startDate, setStartDate] = useState<string | undefined>(undefined);
  const [endDate, setEndDate] = useState<string | undefined>(undefined);
  const hasDateRange = Boolean(startDate || endDate);

  const handleDateChange = (newStart: string | undefined, newEnd: string | undefined) => {
    setStartDate(newStart);
    setEndDate(newEnd);
  };

  // Tick every minute so the relative timestamp ("3 min ago") stays accurate.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  // ── Queries ───────────────────────────────────────────────────────────────────
  // analyticsQueryKeys include the full params object, so adding startDate/endDate
  // automatically busts the cache and triggers a refetch — no manual calls needed.
  const params: AnalyticsParams = { startDate, endDate };
  // Trends now honour the date range: the backend uses start_date/end_date to
  // scope the series and picks daily vs monthly granularity automatically.
  const trendsParams: AnalyticsParams = { startDate, endDate, months: TREND_MONTHS };

  const summaryQuery = useAnalyticsSummary(params);
  const trendsQuery = useAnalyticsTrends(trendsParams);
  const breakdownsQuery = useAnalyticsBreakdowns(params);
  const platformTotalsQuery = useAnalyticsPlatformTotals();

  // Show skeletons during refresh by tracking it in local state, then inject
  // the fresh data atomically into the cache so every widget updates together.
  const handleRefresh = async () => {
    if (refreshInFlight.current) { return; }
    refreshInFlight.current = true;
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      const forceParams = { forceRefresh: true };
      const [freshSummary, freshTrends, freshBreakdowns, freshPlatformTotals] = await Promise.all([
        getAnalyticsSummary({ ...params, ...forceParams }),
        getAnalyticsTrends({ ...trendsParams, ...forceParams }),
        getAnalyticsBreakdowns({ ...params, ...forceParams }),
        getPlatformTotals(forceParams),
      ]);
      queryClient.setQueryData(analyticsQueryKeys.summary(params), freshSummary);
      queryClient.setQueryData(analyticsQueryKeys.trends(trendsParams), freshTrends);
      queryClient.setQueryData(analyticsQueryKeys.breakdowns(params), freshBreakdowns);
      queryClient.setQueryData(analyticsQueryKeys.platformTotals(), freshPlatformTotals);
    } catch (error) {
      if (error instanceof AnalyticsBuildingError) {
        // Nothing stored yet: the figures are being built. The queries below ask again until they arrive.
        queryClient.invalidateQueries({ queryKey: analyticsQueryKeys.all });
      } else {
        setRefreshError(intl.formatMessage(messages.errorTitle));
      }
    } finally {
      refreshInFlight.current = false;
      setIsRefreshing(false);
    }
  };

  // The server answered 202: the first figures are still being built, and the queries ask again by themselves.
  // Once the asking has run out the query is in error and keeps its last failureReason, so the error alone shows.
  const isPreparing = [summaryQuery, trendsQuery, breakdownsQuery, platformTotalsQuery].some(
    (query) => !query.isError && query.failureReason instanceof AnalyticsBuildingError,
  );

  // The asking ran out before the first figures were ready. That is not a failure: say so and offer a retry.
  const isBuilding = (query: { isError: boolean; error: unknown }) => (
    query.isError && query.error instanceof AnalyticsBuildingError
  );
  const isFailed = (query: { isError: boolean; error: unknown }) => query.isError && !isBuilding(query);
  const gaveUpWaiting = [summaryQuery, trendsQuery, breakdownsQuery, platformTotalsQuery].some(isBuilding);

  // isLoading is true only on the very first fetch (no cache at all).
  // When the hook's placeholderData: keepPreviousData option is active (TanStack
  // Query v5) and a date range changes, the query stays 'success' but sets
  // isFetching=true and isPlaceholderData=true. Gate skeletons on both cases.
  const summaryLoading = summaryQuery.isLoading
    || isRefreshing
    || (summaryQuery.isFetching && summaryQuery.isPlaceholderData);
  const trendsLoading = trendsQuery.isLoading
    || isRefreshing
    || (trendsQuery.isFetching && trendsQuery.isPlaceholderData);
  const breakdownsLoading = breakdownsQuery.isLoading
    || isRefreshing
    || (breakdownsQuery.isFetching && breakdownsQuery.isPlaceholderData);

  const summary = summaryQuery.data;
  const trends = trendsQuery.data;
  const breakdowns = breakdownsQuery.data;

  // Derived once per payload rather than on every render — these map over up to
  // 12 points each and the page re-renders on any query settling.
  const { locale } = intl;
  const granularity = trends?.granularity ?? 'month';

  const enrollmentSeries = useMemo(
    () => (trends ? toChartData(trends.enrollments, 'enrollments', locale, granularity) : []),
    [trends, locale, granularity],
  );
  const certificateSeries = useMemo(
    () => (trends?.certificates ? toChartData(trends.certificates, 'certificates', locale, granularity) : []),
    [trends, locale, granularity],
  );
  const registrationSeries = useMemo(
    () => (trends ? toChartData(trends.registrations, 'registrations', locale, granularity) : []),
    [trends, locale, granularity],
  );
  const lifecycleSlices = useMemo(() => {
    if (!breakdowns) { return []; }
    const { courseLifecycle } = breakdowns;
    return [
      { name: intl.formatMessage(messages.lifecycleRunning), value: courseLifecycle.running },
      { name: intl.formatMessage(messages.lifecycleUpcoming), value: courseLifecycle.upcoming },
      { name: intl.formatMessage(messages.lifecycleEnded), value: courseLifecycle.ended },
      { name: intl.formatMessage(messages.lifecycleNoDates), value: courseLifecycle.noDates },
    ].filter((slice) => slice.value > 0);
  }, [breakdowns, intl]);

  const statusCode = (query: { isError: boolean; error: unknown }) => (
    query.isError ? getErrorStatus(query.error) : undefined
  );

  // Trend subtitle reflects the actual data window: the selected date range
  // when one is active, or the rolling month-count window otherwise.
  const trendSubtitle = hasDateRange
    ? intl.formatMessage(messages.trendDateRange, {
      start: startDate
        ? new Date(`${startDate}T12:00:00`).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' })
        : '—',
      end: endDate
        ? new Date(`${endDate}T12:00:00`).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' })
        : intl.formatMessage(messages.today),
    })
    : intl.formatMessage(messages.trendMonths, { months: trends?.months ?? TREND_MONTHS });

  // All-time badge: shown on snapshot metrics when a date range is active.
  const allTimeBadge = hasDateRange ? intl.formatMessage(messages.allTimeBadge) : undefined;

  // Subtitle for point-in-time snapshot cards (lifecycle donut) — shows the
  // end date of the range as the "as of" reference. Distinct from trendSubtitle
  // so future changes to trend wording don't affect snapshot labels.
  const snapshotSubtitle = hasDateRange
    ? intl.formatMessage(messages.trendDateRange, {
      start: startDate
        ? new Date(`${startDate}T12:00:00`).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' })
        : '—',
      end: endDate
        ? new Date(`${endDate}T12:00:00`).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' })
        : intl.formatMessage(messages.today),
    })
    : undefined;

  // A dashboard with no readable numbers at all is an error page, not an empty
  // one — retrying is the only useful action.
  if (isFailed(summaryQuery) && isFailed(trendsQuery) && isFailed(breakdownsQuery)) {
    return (
      <div className="rwaq-page">
        <div className="rwaq-page-header">
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-3">
            <h1 className="rwaq-page-title mb-0">{intl.formatMessage(messages.title)}</h1>
            <DateRangePicker startDate={startDate} endDate={endDate} onChange={handleDateChange} />
          </div>
        </div>
        <div className="rwaq-card">
          <ErrorState
            statusCode={statusCode(summaryQuery)}
            title={intl.formatMessage(messages.errorTitle)}
            onRetry={() => {
              summaryQuery.refetch();
              trendsQuery.refetch();
              breakdownsQuery.refetch();
            }}
          />
        </div>
      </div>
    );
  }

  /** Loading, no-signal and populated are three states, kept out of a ternary chain. */
  const renderChartBody = (
    data: ChartDataPoint[],
    seriesKey: string,
    seriesLabel: string,
    type: ChartType,
    title: string,
    fillHeight = false,
    formatCountAxis = false,
  ) => {
    const fillStyle = fillHeight ? { flex: 1 as const } : undefined;
    if (trendsLoading) {
      return (
        <div style={{ padding: '0 1rem 1rem', ...fillStyle }}>
          <Skeleton height={fillHeight ? '100%' : CHART_HEIGHT} style={{ display: 'block' }} />
        </div>
      );
    }
    // An empty chart under a "Last 12 months" caption claims there was no
    // activity. A failed fetch has to say so instead.
    if (trendsQuery.isError) {
      return (
        <div className="rwaq-dash-card__empty" style={fillStyle}>
          {intl.formatMessage(messages.trendUnavailable)}
        </div>
      );
    }
    if (data.length === 0 || data.every((point) => point[seriesKey] === 0)) {
      return (
        <div className="rwaq-dash-card__empty" style={fillStyle}>
          {intl.formatMessage(
            hasDateRange ? messages.emptySeriesRange : messages.emptySeries,
            { months: trends?.months ?? TREND_MONTHS },
          )}
        </div>
      );
    }
    return (
      <div className={fillHeight ? 'rwaq-chart rwaq-chart--fill' : 'rwaq-chart'}>
        <MetricChart
          type={type}
          data={data}
          series={[seriesKey]}
          ariaLabel={`${title}. ${seriesLabel}.`}
          height={fillHeight ? '100%' : CHART_HEIGHT}
          hideLegend
          formatCountAxis={formatCountAxis}
        />
      </div>
    );
  };

  const renderChartCard = (
    title: string,
    subtitle: string,
    data: ChartDataPoint[],
    seriesKey: string,
    seriesLabel: string,
    type: ChartType,
    infoText?: string,
  ) => (
    <div className="rwaq-card rwaq-dash-card">
      <div className="rwaq-dash-card__head">
        {infoText ? (
          <InfoTooltip text={infoText}>
            <h3 className="rwaq-section-title mb-0">{title}</h3>
          </InfoTooltip>
        ) : (
          <h3 className="rwaq-section-title mb-0">{title}</h3>
        )}
        <span className="rwaq-dash-card__sub">{subtitle}</span>
      </div>
      {renderChartBody(data, seriesKey, seriesLabel, type, title)}
    </div>
  );

  /**
   * Certificates get a stated reason rather than a flat zero line when the
   * backend reports them unreadable — a chart of zeros would assert that none
   * were issued, which is a different claim.
   */
  const renderCertificateTrend = () => {
    if (!trendsLoading && !trendsQuery.isError && trends && trends.certificates === null) {
      return (
        <div className="rwaq-card rwaq-dash-card">
          <div className="rwaq-dash-card__head">
            <InfoTooltip text={intl.formatMessage(messages.infoCertTrend)}>
              <h3 className="rwaq-section-title mb-0">
                {intl.formatMessage(messages.certificateTrend)}
              </h3>
            </InfoTooltip>
          </div>
          <p className="text-muted mb-0">{intl.formatMessage(messages.certificatesUnreadable)}</p>
        </div>
      );
    }
    return renderChartCard(
      intl.formatMessage(messages.certificateTrend),
      trendSubtitle,
      certificateSeries,
      'certificates',
      intl.formatMessage(messages.seriesCertificates),
      'line',
      intl.formatMessage(messages.infoCertTrend),
    );
  };

  /** Loading, populated and empty are three distinct states, not a ternary chain. */
  const renderLifecycle = () => {
    if (breakdownsLoading) {
      return (
        <div className="rwaq-chart" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Skeleton circle width={CHART_HEIGHT} height={CHART_HEIGHT} />
        </div>
      );
    }
    if (lifecycleSlices.length === 0) {
      return (
        <p className="text-muted text-center py-4 mb-0">
          {intl.formatMessage(messages.emptyTable)}
        </p>
      );
    }
    return (
      <div className="rwaq-chart">
        <MetricChart
          type="donut"
          data={lifecycleSlices}
          ariaLabel={`${intl.formatMessage(messages.lifecycleTitle)}. ${
            lifecycleSlices.map((slice) => `${slice.name}: ${slice.value}`).join(', ')
          }.`}
          height={CHART_HEIGHT}
        />
      </div>
    );
  };

  /** Skeleton placeholder for the tables section shown while breakdowns load. */
  const renderTableSkeletons = () => (
    <>
      {/* Row 1: lifecycle donut + enrollment modes */}
      <div className="rwaq-dash-grid rwaq-dash-grid--halves">
        <div className="rwaq-card rwaq-dash-card">
          <div className="rwaq-dash-card__head">
            <Skeleton height="1.25rem" width="60%" />
          </div>
          <div
            className="rwaq-chart"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: CHART_HEIGHT,
            }}
          >
            <Skeleton circle width={CHART_HEIGHT} height={CHART_HEIGHT} />
          </div>
        </div>
        <div className="rwaq-card rwaq-dash-card">
          <div className="rwaq-dash-card__head">
            <Skeleton height="1.25rem" width="60%" />
          </div>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={{ display: 'flex', gap: '0.5rem', padding: '0.375rem 0' }}>
              <Skeleton height="0.875rem" style={{ flex: 2 }} />
              <Skeleton height="0.875rem" style={{ flex: 1 }} />
              <Skeleton height="0.875rem" style={{ flex: 1 }} />
            </div>
          ))}
        </div>
      </div>
      {/* Row 2: top courses + orgs */}
      <div className="rwaq-dash-grid rwaq-dash-grid--halves">
        {[0, 1].map((i) => (
          <div key={i} className="rwaq-card rwaq-dash-card">
            <div className="rwaq-dash-card__head">
              <Skeleton height="1.25rem" width="60%" />
            </div>
            {[0, 1, 2, 3].map((j) => (
              <div key={j} style={{ display: 'flex', gap: '0.5rem', padding: '0.375rem 0' }}>
                <Skeleton height="0.875rem" style={{ flex: 2 }} />
                <Skeleton height="0.875rem" style={{ flex: 1 }} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );

  /** Four stat tiles stacked vertically — rendered as the left column beside the chart. */
  const renderStatStack = (data: AnalyticsBreakdowns) => (
    <div className="rwaq-stat-stack">
      <div className="rwaq-card">
        <StatTile
          label={intl.formatMessage(messages.certCoverage)}
          value={formatPercent(data.certificates.coveragePct)}
          hint={intl.formatMessage(messages.certCoverageHint, {
            withCert: data.certificates.coursesWithCertificate,
            total: data.certificates.totalCourses,
          })}
          unavailableHint={intl.formatMessage(messages.noCoursesYet)}
          badge={allTimeBadge}
          info={intl.formatMessage(messages.infoCertCoverage)}
        />
      </div>
      <div className="rwaq-card">
        <StatTile
          label={intl.formatMessage(messages.certIssuance)}
          value={formatPercent(data.certificates.issuancePct)}
          hint={intl.formatMessage(messages.certIssuanceHint)}
          unavailableHint={intl.formatMessage(messages.certificatesUnreadable)}
          info={intl.formatMessage(messages.infoCertIssuance)}
        />
      </div>
      <div className="rwaq-card">
        <StatTile
          label={intl.formatMessage(messages.programCompletion)}
          value={formatPercent(data.programs.completionPct)}
          hint={intl.formatMessage(messages.programCompletionHint, {
            completions: data.programs.completions,
            enrollments: data.programs.enrollments,
          })}
          unavailableHint={intl.formatMessage(messages.noProgramEnrollments)}
          info={intl.formatMessage(messages.infoProgramCompletion)}
        />
      </div>
      <div className="rwaq-card">
        <StatTile
          label={intl.formatMessage(messages.legacyTitle)}
          value={formatPercent(data.legacyMigration.progressPct)}
          hint={intl.formatMessage(messages.legacyHint, {
            signedIn: data.legacyMigration.signedInAtLeastOnce,
            total: data.legacyMigration.legacyAccounts,
          })}
          unavailableHint={intl.formatMessage(messages.legacyNone)}
          badge={intl.formatMessage(messages.allTimeBadge)}
          info={intl.formatMessage(messages.infoLegacyMigration)}
        />
      </div>
    </div>
  );

  /** All-time platform totals: one label/value row per figure of the old Rwaq Reports screen. */
  const renderPlatformTotals = () => {
    const totals = platformTotalsQuery.isError ? undefined : platformTotalsQuery.data;
    const unavailable = intl.formatMessage(messages.unavailable);
    const count = (value: number | undefined) => (value === undefined ? unavailable : formatCount(value));
    const percent = (value: number | null | undefined) => formatPercent(value ?? null) ?? unavailable;
    // No locale argument, so the digits match the formatCount rows.
    const decimal = (value: number | null | undefined) => value?.toLocaleString() ?? unavailable;
    // `value` is what the table shows, `raw` is what the CSV carries (no separators, empty when unavailable).
    const rows = [
      {
        key: 'users',
        label: messages.totalUsers,
        info: messages.infoTotalUsers,
        value: count(totals?.totalUsers),
        raw: totals?.totalUsers,
      },
      {
        key: 'enrolledBefore',
        label: messages.enrolledBeforeEnd,
        info: messages.infoEnrolledBeforeEnd,
        value: count(totals?.enrolledBeforeEnd),
        raw: totals?.enrolledBeforeEnd,
      },
      {
        key: 'enrolledAfter',
        label: messages.enrolledAfterEnd,
        info: messages.infoEnrolledAfterEnd,
        value: count(totals?.enrolledAfterEnd),
        raw: totals?.enrolledAfterEnd,
      },
      {
        key: 'unenrollments',
        label: messages.totalUnenrollments,
        info: messages.infoTotalUnenrollments,
        value: count(totals?.totalUnenrollments),
        raw: totals?.totalUnenrollments,
      },
      {
        key: 'enrollments',
        label: messages.totalEnrollments,
        info: messages.infoTotalEnrollments,
        value: count(totals?.totalEnrollments),
        raw: totals?.totalEnrollments,
      },
      {
        key: 'enrollmentsEnded',
        label: messages.averageEnrollmentsEnded,
        info: messages.infoEnrollmentsEnded,
        value: decimal(totals?.averageEnrollmentsEndedCourses),
        raw: totals?.averageEnrollmentsEndedCourses,
      },
      {
        key: 'completionsEnded',
        label: messages.averageCompletionsEnded,
        info: messages.infoCompletionsEnded,
        value: decimal(totals?.averageCompletionsEndedCourses),
        raw: totals?.averageCompletionsEndedCourses,
      },
      {
        key: 'completion',
        label: messages.averageCompletion,
        info: messages.infoAverageCompletion,
        value: percent(totals?.completionPct),
        raw: totals?.completionPct,
      },
      {
        key: 'coursesPerLearner',
        label: messages.averageCoursesPerLearner,
        info: messages.infoCoursesPerLearner,
        value: decimal(totals?.averageCoursesPerActiveLearner),
        raw: totals?.averageCoursesPerActiveLearner,
      },
    ];

    const handleDownload = () => {
      if (!totals) { return; }
      const lines = [
        [intl.formatMessage(messages.platformTotalsTitle)],
        [intl.formatMessage(messages.platformTotalsColMetric), intl.formatMessage(messages.platformTotalsColValue)],
        ...rows.map((row) => [intl.formatMessage(row.label), row.raw]),
      ];
      // The BOM lets Excel read the Arabic labels as UTF-8.
      const csv = `\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
      const stamp = new Date().toISOString()
        .slice(0, 19)
        .replace('T', '_')
        .replace(/:/g, '-');
      saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `users_${stamp}.csv`);
    };

    return (
      <div className="rwaq-card rwaq-dash-card">
        <div className="d-flex justify-content-between align-items-center" style={{ gap: '0.75rem' }}>
          <div className="rwaq-dash-card__head">
            <InfoTooltip text={intl.formatMessage(messages.infoPlatformTotals)}>
              <h3 className="rwaq-section-title mb-0">
                {intl.formatMessage(messages.platformTotalsTitle)}
              </h3>
            </InfoTooltip>
            <span className="rwaq-dash-card__sub">{intl.formatMessage(messages.allTimeBadge)}</span>
          </div>
          <DownloadButton
            label={intl.formatMessage(csvDownloadMessages.download)}
            pendingLabel={intl.formatMessage(csvDownloadMessages.downloading)}
            isPending={false}
            size="sm"
            disabled={!totals}
            onClick={handleDownload}
          />
        </div>
        <MiniTable
          caption={intl.formatMessage(messages.platformTotalsTitle)}
          rows={rows}
          rowKey={(row) => row.key}
          isLoading={platformTotalsQuery.isLoading || isRefreshing}
          columns={[
            {
              label: intl.formatMessage(messages.platformTotalsColMetric),
              render: (row) => (
                <InfoTooltip text={intl.formatMessage(row.info)}>
                  <span>{intl.formatMessage(row.label)}</span>
                </InfoTooltip>
              ),
            },
            { label: intl.formatMessage(messages.platformTotalsColValue), render: (row) => row.value, isNumeric: true },
          ]}
        />
      </div>
    );
  };

  /** Table breakdowns — rendered after all charts. */
  const renderTables = (data: AnalyticsBreakdowns) => (
    <>
      {/* Row 1: course lifecycle donut + enrollment modes */}
      <div className="rwaq-dash-grid rwaq-dash-grid--halves">
        <div className="rwaq-card rwaq-dash-card">
          <div className="rwaq-dash-card__head">
            <InfoTooltip text={intl.formatMessage(messages.infoCourseLifecycle)}>
              <h3 className="rwaq-section-title mb-0">
                {intl.formatMessage(messages.lifecycleTitle)}
              </h3>
            </InfoTooltip>
            {snapshotSubtitle && (
              <span className="rwaq-dash-card__sub">{snapshotSubtitle}</span>
            )}
          </div>
          {renderLifecycle()}
        </div>

        <div className="rwaq-card rwaq-dash-card">
          <div className="rwaq-dash-card__head">
            <InfoTooltip text={intl.formatMessage(messages.infoEnrollmentModes)}>
              <h3 className="rwaq-section-title mb-0">
                {intl.formatMessage(messages.modesTitle)}
              </h3>
            </InfoTooltip>
            <span className="rwaq-dash-card__sub">{intl.formatMessage(messages.modesHint)}</span>
          </div>
          {data.enrollmentModes.length > 0 ? (
            <MiniTable
              caption={intl.formatMessage(messages.modesTitle)}
              rows={data.enrollmentModes}
              rowKey={(row) => row.mode}
              columns={[
                { label: intl.formatMessage(messages.modeColMode), render: (row) => modeLabel(intl, row.mode) },
                {
                  label: intl.formatMessage(messages.modeColEnrollments),
                  render: (row) => formatCount(row.count),
                  isNumeric: true,
                },
                {
                  label: intl.formatMessage(messages.modeColShare),
                  render: (row) => formatPercent(row.sharePct) ?? intl.formatMessage(messages.none),
                  isNumeric: true,
                },
              ]}
            />
          ) : (
            <p className="text-muted text-center py-4 mb-0">
              {intl.formatMessage(messages.emptyTable)}
            </p>
          )}
        </div>
      </div>

      {/* Row 2: top 10 courses + top 10 organizations */}
      <div className="rwaq-dash-grid rwaq-dash-grid--halves">
        <div className="rwaq-card rwaq-dash-card">
          <div className="rwaq-dash-card__head">
            <InfoTooltip text={intl.formatMessage(messages.infoBusiestCourses)}>
              <h3 className="rwaq-section-title mb-0">
                {intl.formatMessage(messages.topCoursesTitle)}
              </h3>
            </InfoTooltip>
            {data.catalogConcentration.topSharePct !== null && (
              <span className="rwaq-dash-card__sub">
                {intl.formatMessage(messages.topCoursesHint, {
                  share: data.catalogConcentration.topSharePct,
                })}
              </span>
            )}
          </div>
          <MiniTable<TopCourse>
            caption={intl.formatMessage(messages.topCoursesTitle)}
            rows={data.catalogConcentration.courses}
            rowKey={(row) => row.courseId}
            maxHeight={280}
            columns={[
              {
                label: intl.formatMessage(messages.courseColName),
                render: (row) => (
                  <>
                    <div className="rwaq-user-cell__name" dir="auto">{row.displayName}</div>
                    <div className="rwaq-user-cell__meta">{row.courseId}</div>
                  </>
                ),
              },
              {
                label: intl.formatMessage(messages.courseColEnrollments),
                render: (row) => formatCount(row.enrollments),
                isNumeric: true,
              },
            ]}
          />
        </div>

        <div className="rwaq-card rwaq-dash-card">
          <div className="rwaq-dash-card__head">
            <InfoTooltip text={intl.formatMessage(messages.infoOrgsLeaderboard)}>
              <h3 className="rwaq-section-title mb-0">
                {intl.formatMessage(messages.orgsTitle)}
              </h3>
            </InfoTooltip>
          </div>
          <MiniTable<OrganizationRow>
            caption={intl.formatMessage(messages.orgsTitle)}
            rows={data.organizations}
            rowKey={(row) => row.shortName}
            maxHeight={280}
            columns={[
              { label: intl.formatMessage(messages.orgColName), render: (row) => row.name },
              {
                label: intl.formatMessage(messages.orgColCourses),
                render: (row) => formatCount(row.courses),
                isNumeric: true,
              },
              {
                label: intl.formatMessage(messages.orgColEnrollments),
                render: (row) => formatCount(row.enrollments),
                isNumeric: true,
              },
              {
                label: intl.formatMessage(messages.orgColAdmins),
                render: (row) => formatCount(row.admins),
                isNumeric: true,
              },
            ]}
          />
        </div>
      </div>
    </>
  );

  const generatedAt = summary?.generatedAt ?? trends?.generatedAt ?? breakdowns?.generatedAt;

  // The backend returns new_registrations_this_month in both all-time and date-range
  // mode: in all-time mode it is the current calendar month count; in date-range mode
  // the service reuses this key to carry the in-range count.
  const registrationKpiRaw = summary?.newRegistrationsThisMonth;
  const registrationKpiValue = summaryQuery.isError ? null : registrationKpiRaw;

  return (
    <div className="rwaq-page">
      <div className="rwaq-page-header">
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-3">
          <h1 className="rwaq-page-title mb-0">{intl.formatMessage(messages.title)}</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {generatedAt && (
              <span style={{ fontSize: '0.8125rem', color: 'var(--rwaq-muted, #6B757F)' }}>
                {intl.formatMessage(messages.lastUpdated, { time: formatRelativeTime(generatedAt, intl) })}
              </span>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              aria-label={intl.formatMessage(messages.refreshAriaLabel)}
              style={{
                border: 'none',
                background: 'transparent',
                padding: '0.25rem',
                cursor: isRefreshing ? 'not-allowed' : 'pointer',
                opacity: isRefreshing ? 0.5 : 1,
                color: 'var(--rwaq-muted, #6B757F)',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              <Icon
                src={Refresh}
                style={{
                  width: '1.125rem',
                  height: '1.125rem',
                  animation: isRefreshing ? 'rwaq-spin 0.8s linear infinite' : 'none',
                }}
              />
            </button>
            <DateRangePicker startDate={startDate} endDate={endDate} onChange={handleDateChange} />
          </div>
        </div>
      </div>

      {/* ── 1. Numbers ──────────────────────────────────────────────────────── */}

      {refreshError && (
        <Alert variant="danger">{refreshError}</Alert>
      )}

      {isPreparing && (
        <Alert variant="info">{intl.formatMessage(messages.preparing)}</Alert>
      )}

      {gaveUpWaiting && (
        <Alert
          variant="info"
          actions={[
            <Button
              key="retry"
              size="sm"
              onClick={() => queryClient.invalidateQueries({ queryKey: analyticsQueryKeys.all })}
            >
              {intl.formatMessage(errorStateMessages.retry)}
            </Button>,
          ]}
        >
          {intl.formatMessage(messages.stillPreparing)}
        </Alert>
      )}

      {isFailed(summaryQuery) && (
        <Alert variant="danger">{intl.formatMessage(messages.errorTitle)}</Alert>
      )}

      {/* KPI tiles — first to paint, cheapest query. */}
      <div className="rwaq-dash-grid rwaq-dash-grid--kpi">
        {/* learners, enrollments, runningCourses all respond to the date range now.
            activePrograms has no date dimension and remains all-time; its badge says so. */}
        <KpiCard
          label={intl.formatMessage(messages.kpiLearners)}
          value={formatCount(summaryQuery.isError ? null : summary?.totalLearners)}
          isLoading={summaryLoading}
          info={intl.formatMessage(messages.infoLearners)}
        />
        <KpiCard
          label={intl.formatMessage(messages.kpiEnrollments)}
          value={formatCount(summaryQuery.isError ? null : summary?.activeEnrollments)}
          isLoading={summaryLoading}
          info={intl.formatMessage(messages.infoEnrollments)}
        />
        <KpiCard
          label={intl.formatMessage(messages.kpiCoursesRunning)}
          value={formatCount(summaryQuery.isError ? null : summary?.runningCourses)}
          isLoading={summaryLoading}
          info={intl.formatMessage(messages.infoCoursesRunning)}
          sparkline={summary ? (
            <span className="rwaq-kpi-context">
              {intl.formatMessage(messages.kpiOfTotal, { total: formatCount(summary.totalCourses) })}
            </span>
          ) : undefined}
        />
        <KpiCard
          label={intl.formatMessage(messages.kpiProgramsActive)}
          value={formatCount(summaryQuery.isError ? null : summary?.activePrograms)}
          isLoading={summaryLoading}
          info={intl.formatMessage(messages.infoProgramsActive)}
          badge={allTimeBadge}
        />
        {/* Registrations: shows date-range count when a range is selected,
            otherwise shows the current month with a month-over-month delta. */}
        <KpiCard
          label={intl.formatMessage(hasDateRange ? messages.kpiRegistrationsRange : messages.kpiRegistrations)}
          value={formatCount(registrationKpiValue)}
          delta={hasDateRange ? undefined : (summary?.newRegistrationsDeltaPct ?? undefined)}
          isLoading={summaryLoading}
          info={intl.formatMessage(messages.infoRegistrations)}
        />
      </div>

      {/* ── 2. Registration chart + Stats ──────────────────────────────────── */}
      {/* Left column (2fr): registration trend. Right column (1fr): 4 stat tiles. */}
      <div className="rwaq-dash-grid rwaq-dash-grid--split">
        <div className="rwaq-card rwaq-dash-card rwaq-dash-card--fill">
          <div className="rwaq-dash-card__head">
            <InfoTooltip text={intl.formatMessage(messages.infoRegistrationTrend)}>
              <h3 className="rwaq-section-title mb-0">
                {intl.formatMessage(messages.registrationTrend)}
              </h3>
            </InfoTooltip>
            <span className="rwaq-dash-card__sub">{trendSubtitle}</span>
          </div>
          {renderChartBody(
            registrationSeries,
            'registrations',
            intl.formatMessage(messages.seriesRegistrations),
            'bar',
            intl.formatMessage(messages.registrationTrend),
            true,
            true,
          )}
        </div>
        {breakdownsLoading ? (
          <div className="rwaq-stat-stack">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="rwaq-card">
                <div className="rwaq-stat-tile">
                  <Skeleton height="0.75rem" width="50%" style={{ marginBottom: '0.5rem' }} />
                  <Skeleton height="1.5rem" width="40%" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          breakdowns && renderStatStack(breakdowns)
        )}
      </div>

      {/* ── 3. Graphs (max 2 per row) ───────────────────────────────────────── */}

      {/* Row A: enrollment trend + certificate trend */}
      <div className="rwaq-dash-grid rwaq-dash-grid--halves">
        {renderChartCard(
          intl.formatMessage(messages.enrollmentTrend),
          trendSubtitle,
          enrollmentSeries,
          'enrollments',
          intl.formatMessage(messages.seriesEnrollments),
          'bar',
          intl.formatMessage(messages.infoEnrollmentTrend),
        )}
        {renderCertificateTrend()}
      </div>

      {isFailed(trendsQuery) && (
        <Alert variant="danger">{intl.formatMessage(messages.errorTitle)}</Alert>
      )}

      {/* ── 3. Tables ───────────────────────────────────────────────────────── */}

      {breakdownsLoading ? renderTableSkeletons() : (breakdowns && renderTables(breakdowns))}

      {isFailed(breakdownsQuery) && (
        <Alert variant="danger">{intl.formatMessage(messages.errorTitle)}</Alert>
      )}

      {/* ── 4. All-time platform totals ─────────────────────────────────────── */}
      {/* Below a divider, away from the date-filtered figures: the range does not apply here.
          A separator's children are presentational, so the caption is also its accessible name. */}
      <div
        className="rwaq-dash-divider"
        role="separator"
        aria-label={intl.formatMessage(messages.platformTotalsDivider)}
      >
        {intl.formatMessage(messages.platformTotalsDivider)}
      </div>
      {renderPlatformTotals()}
    </div>
  );
};

export default DashboardPage;
