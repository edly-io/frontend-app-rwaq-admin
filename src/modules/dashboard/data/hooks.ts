/**
 * Dashboard analytics hooks.
 * Components import from this file only — never from api.ts directly.
 *
 * Four independent queries rather than one combined fetch, so a slow
 * aggregate cannot hold up the KPI row. The backend serves a result stored in
 * the background and stamps every payload with generatedAt (EDLYCSRWAQ-403).
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { appId } from '@src/constants';
import type { RefreshEntry } from '@src/components/stats/useStatsRefresh';
import {
  AnalyticsBuildingError,
  getAnalyticsBreakdowns,
  getAnalyticsSummary,
  getAnalyticsTrends,
  getPlatformTotals,
} from './api';
import type {
  AnalyticsBreakdowns,
  AnalyticsParams,
  AnalyticsSummary,
  AnalyticsTrends,
  PlatformTotals,
  SnapshotFlags,
} from './types';

export const analyticsQueryKeys = {
  all: [appId, 'analytics'] as const,
  summary: (params: AnalyticsParams) => [...analyticsQueryKeys.all, 'summary', params] as const,
  trends: (params: AnalyticsParams) => [...analyticsQueryKeys.all, 'trends', params] as const,
  breakdowns: (params: AnalyticsParams) => [...analyticsQueryKeys.all, 'breakdowns', params] as const,
  platformTotals: () => [...analyticsQueryKeys.all, 'platformTotals'] as const,
};

// The server answers from a result stored in the background and refreshes it at most once an hour.
//  - Until the first result exists it answers 202. Only that case is asked again, first after half of
//    retry_after, then twice as long each time up to MAX_BUILD_DELAY_MS, MAX_BUILD_ATTEMPTS times in
//    all (about 25 minutes). A failed call is never sent again by itself: every re-send used to start
//    another heavy build on the server.
//  - While a refresh runs (`refreshing`), the stored numbers stay on screen and the query asks again
//    every REFRESH_POLL_MS until the new numbers arrive. A tab that comes back to the front does not refetch.
const MAX_BUILD_ATTEMPTS = 15;
const MAX_BUILD_DELAY_MS = 120_000;
const REFRESH_POLL_MS = 20_000;

export const analyticsQueryOptions = <T extends SnapshotFlags>() => ({
  staleTime: 5 * 60 * 1000,
  placeholderData: keepPreviousData,
  refetchOnWindowFocus: false,
  retry: (failureCount: number, error: unknown) => (
    error instanceof AnalyticsBuildingError && failureCount < MAX_BUILD_ATTEMPTS
  ),
  retryDelay: (failureCount: number, error: unknown) => (
    error instanceof AnalyticsBuildingError
      ? Math.min(MAX_BUILD_DELAY_MS, (error.retryAfterSeconds * 500) * 2 ** failureCount)
      : 0
  ),
  refetchInterval: (query: { state: { data: T | undefined } }) => (
    query.state.data?.refreshing ? REFRESH_POLL_MS : false
  ),
});

/** Headline counts for the KPI row. */
export const useAnalyticsSummary = (params: AnalyticsParams = {}) => useQuery({
  queryKey: analyticsQueryKeys.summary(params),
  queryFn: () => getAnalyticsSummary(params),
  ...analyticsQueryOptions<AnalyticsSummary>(),
});

/** Bounded monthly series for the trend charts. */
export const useAnalyticsTrends = (params: AnalyticsParams = {}) => useQuery({
  queryKey: analyticsQueryKeys.trends(params),
  queryFn: () => getAnalyticsTrends(params),
  ...analyticsQueryOptions<AnalyticsTrends>(),
});

/** Grouped aggregates for the breakdown cards and tables. */
export const useAnalyticsBreakdowns = (params: AnalyticsParams = {}) => useQuery({
  queryKey: analyticsQueryKeys.breakdowns(params),
  queryFn: () => getAnalyticsBreakdowns(params),
  ...analyticsQueryOptions<AnalyticsBreakdowns>(),
});

/** All-time platform totals. Not tied to the date range, so the key has no params. */
export const useAnalyticsPlatformTotals = () => useQuery({
  queryKey: analyticsQueryKeys.platformTotals(),
  queryFn: () => getPlatformTotals(),
  ...analyticsQueryOptions<PlatformTotals>(),
});

/** What a strip's refresh button fetches again for the Dashboard's summary, trends and breakdowns of `params`. */
export const analyticsStatsRefresh = (
  params: AnalyticsParams,
  trendsParams: AnalyticsParams,
): RefreshEntry[] => [
  { queryKey: analyticsQueryKeys.summary(params), fetch: () => getAnalyticsSummary({ ...params, forceRefresh: true }) },
  {
    queryKey: analyticsQueryKeys.trends(trendsParams),
    fetch: () => getAnalyticsTrends({ ...trendsParams, forceRefresh: true }),
  },
  {
    queryKey: analyticsQueryKeys.breakdowns(params),
    fetch: () => getAnalyticsBreakdowns({ ...params, forceRefresh: true }),
  },
];
