/**
 * Dashboard analytics API — the ONLY file that changes when the backend evolves.
 * Components call the hooks in hooks.ts, never this file directly.
 *
 *   GET /api/v1/admin/analytics/summary/
 *   GET /api/v1/admin/analytics/trends/?months=12
 *   GET /api/v1/admin/analytics/breakdowns/
 *   GET /api/v1/admin/analytics/platform-totals/
 *
 * Four calls rather than one, matching the backend's split by query cost: the
 * KPI row renders as soon as the cheap counts land instead of waiting on the
 * grouped aggregates. Platform totals take no date range or org.
 *
 * Host: Studio (CMS), matching the users and organizations modules.
 * Authentication: Superuser only (IsSuperAdmin — is_staff=True without is_superuser returns 403).
 * Case: snake_case on the wire, camelCase in the app.
 */
import { camelCaseObject, snakeCaseObject } from '@edx/frontend-platform';
import { getAuthenticatedHttpClient } from '@edx/frontend-platform/auth';
import { getStudioApiUrl } from '@src/data/utils';
import type {
  AnalyticsBreakdowns,
  AnalyticsParams,
  AnalyticsSummary,
  AnalyticsTrends,
  PlatformTotals,
} from './types';

const getAnalyticsBaseUrl = () => getStudioApiUrl('/api/v1/admin/analytics');

/** Seconds to wait before asking again when the server does not say. */
const DEFAULT_RETRY_AFTER_SECONDS = 30;

/**
 * The server answered 202: the first result is still being built in the background.
 * Not a failure. The hooks ask again after `retryAfterSeconds`.
 */
export class AnalyticsBuildingError extends Error {
  retryAfterSeconds: number;

  constructor(retryAfterSeconds: number = DEFAULT_RETRY_AFTER_SECONDS) {
    super('Analytics figures are being prepared');
    this.name = 'AnalyticsBuildingError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** GET one analytics endpoint. A 202 means "building": it throws AnalyticsBuildingError instead of returning data. */
const getAnalytics = async <T>(path: string, params: object): Promise<T> => {
  const response = await getAuthenticatedHttpClient().get(`${getAnalyticsBaseUrl()}${path}`, {
    params: snakeCaseObject(params),
  });
  if (response.status === 202) {
    const retryAfter = Number(response.data?.retry_after);
    throw new AnalyticsBuildingError(retryAfter > 0 ? retryAfter : DEFAULT_RETRY_AFTER_SECONDS);
  }
  return camelCaseObject(response.data) as T;
};

/** GET summary/ — headline counts. */
export const getAnalyticsSummary = async (
  params: AnalyticsParams = {},
): Promise<AnalyticsSummary> => getAnalytics<AnalyticsSummary>('/summary/', params);

/** GET trends/ — bounded monthly series. */
export const getAnalyticsTrends = async (
  params: AnalyticsParams = {},
): Promise<AnalyticsTrends> => getAnalytics<AnalyticsTrends>('/trends/', params);

/** GET breakdowns/ — grouped aggregates. */
export const getAnalyticsBreakdowns = async (
  params: AnalyticsParams = {},
): Promise<AnalyticsBreakdowns> => getAnalytics<AnalyticsBreakdowns>('/breakdowns/', params);

/** GET platform-totals/ — all-time totals, takes no date range or org. */
export const getPlatformTotals = async (
  params: Pick<AnalyticsParams, 'forceRefresh'> = {},
): Promise<PlatformTotals> => getAnalytics<PlatformTotals>('/platform-totals/', params);
