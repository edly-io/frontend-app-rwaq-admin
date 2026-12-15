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
    expect(options.retry(14, new AnalyticsBuildingError(30))).toBe(true);
  });

  it('stops asking after about twenty five minutes of waiting', () => {
    expect(options.retry(14, new AnalyticsBuildingError(30))).toBe(true);
    expect(options.retry(15, new AnalyticsBuildingError(30))).toBe(false);
  });

  it('never sends a failed call again by itself', () => {
    expect(options.retry(0, new Error('Request failed with status code 504'))).toBe(false);
    expect(options.retry(0, undefined)).toBe(false);
  });

  it('waits longer each time, up to two minutes', () => {
    const delays = [0, 1, 2, 3, 4, 10].map((count) => options.retryDelay(count, new AnalyticsBuildingError(30)));
    expect(delays).toEqual([15_000, 30_000, 60_000, 120_000, 120_000, 120_000]);
  });

  it('adds up to about twenty five minutes over all the attempts', () => {
    const total = Array.from({ length: 15 }, (_, count) => options.retryDelay(count, new AnalyticsBuildingError(30)))
      .reduce((sum, delay) => sum + delay, 0);
    expect(total).toBeGreaterThan(20 * 60_000);
    expect(total).toBeLessThan(30 * 60_000);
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
