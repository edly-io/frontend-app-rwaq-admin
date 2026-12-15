/**
 * Query options of the dashboard analytics hooks (EDLYCSRWAQ-403).
 *
 * A failed call is never sent again by itself, because every re-send used to start another heavy build
 * on the server. Only the 202 "still being built" answer is asked again, and only while a background
 * refresh runs does the query poll.
 */
import { AnalyticsBuildingError } from './api';
import { analyticsQueryOptions } from './hooks';

const options = analyticsQueryOptions<{ refreshing?: boolean }>();

describe('analytics query options', () => {
  it('asks again while the first result is being built', () => {
    expect(options.retry(0, new AnalyticsBuildingError(30))).toBe(true);
    expect(options.retry(19, new AnalyticsBuildingError(30))).toBe(true);
  });

  it('stops asking after about ten minutes of waiting', () => {
    expect(options.retry(20, new AnalyticsBuildingError(30))).toBe(false);
  });

  it('never sends a failed call again by itself', () => {
    expect(options.retry(0, new Error('Request failed with status code 504'))).toBe(false);
    expect(options.retry(0, undefined)).toBe(false);
  });

  it('waits the time the server asked for before asking again', () => {
    expect(options.retryDelay(0, new AnalyticsBuildingError(45))).toBe(45_000);
  });

  it('does not refetch when the tab comes back to the front', () => {
    expect(options.refetchOnWindowFocus).toBe(false);
  });

  it('polls only while a background refresh runs', () => {
    expect(options.refetchInterval({ state: { data: { refreshing: true } } })).toBe(20_000);
    expect(options.refetchInterval({ state: { data: { refreshing: false } } })).toBe(false);
    expect(options.refetchInterval({ state: { data: undefined } })).toBe(false);
  });
});
