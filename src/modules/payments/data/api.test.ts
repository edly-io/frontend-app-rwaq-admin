/**
 * Payments API — the wire format: snake_case params with empty filters
 * dropped, camelCase results, and the CSV download with the same filters
 * minus paging.
 */
import { getAuthenticatedHttpClient } from '@edx/frontend-platform/auth';
import {
  downloadPaymentsCsv,
  forceRefreshSubscriptions,
  getPaymentOrders,
  getPaymentsSummary,
  getSubscriptionPackages,
  grantSubscriptions,
  revokeSubscription,
} from './api';

jest.mock('@edx/frontend-platform/auth', () => ({
  getAuthenticatedHttpClient: jest.fn(),
}));

jest.mock('@edx/frontend-platform', () => {
  const actual = jest.requireActual('@edx/frontend-platform');
  return {
    ...actual,
    getConfig: jest.fn(() => ({ STUDIO_BASE_URL: 'http://studio.local:8001' })),
  };
});

const BASE = 'http://studio.local:8001/api/v1/admin/payments';
const get = jest.fn();
const post = jest.fn();

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  (getAuthenticatedHttpClient as jest.Mock).mockReturnValue({ get, post });
});

describe('payments api', () => {
  it('sends snake_case filters, drops empty ones, and camelCases the summary', async () => {
    get.mockResolvedValue({
      data: {
        net_sales: '700.00',
        total_collected: '805.00',
        admin_enrollments: 1,
        series: [{ period: '2026-09-01', net_sales: '600.00' }],
      },
    });

    const summary = await getPaymentsSummary({
      startDate: '2026-09-01', endDate: undefined, org: '', granularity: 'week',
    });

    expect(get).toHaveBeenCalledWith(`${BASE}/summary/`, {
      params: { start_date: '2026-09-01', granularity: 'week' },
    });
    expect(summary.netSales).toBe('700.00');
    expect(summary.totalCollected).toBe('805.00');
    expect(summary.adminEnrollments).toBe(1);
    expect(summary.series[0].netSales).toBe('600.00');
  });

  it('lists orders with paging, search and filters', async () => {
    get.mockResolvedValue({
      data: {
        pagination: {
          count: 1, num_pages: 1, next: null, previous: null,
        },
        results: [{ wordpress_order_id: 'wp-1', order_date: '2026-09-10T10:00:00Z', items: [] }],
      },
    });

    const page = await getPaymentOrders({
      org: 'TPA',
      source: 'wordpress',
      coupon: 'with',
      search: 'buyer',
      ordering: '-order_date',
      page: 2,
      pageSize: 10,
    });

    expect(get).toHaveBeenCalledWith(`${BASE}/orders/`, {
      params: {
        org: 'TPA',
        source: 'wordpress',
        coupon: 'with',
        search: 'buyer',
        ordering: '-order_date',
        page: 2,
        page_size: 10,
      },
    });
    expect(page.pagination.numPages).toBe(1);
    expect(page.results[0].wordpressOrderId).toBe('wp-1');
  });

  it('camelCases the partner fields of an order and its coupons', async () => {
    get.mockResolvedValue({
      data: {
        pagination: {},
        results: [{
          partner_actual_price: '100.00',
          partner_discount_amount: '6.67',
          partner_net_amount: '93.33',
          partner_tax_amount: '14.00',
          partner_amount_paid: '107.33',
          coupons: [{ code: 'SAVE10', discount_amount: '10.00', partner_discount_amount: '6.67' }],
          items: [],
        }],
      },
    });

    const page = await getPaymentOrders({ org: 'TPA' });

    expect(page.results[0].partnerNetAmount).toBe('93.33');
    expect(page.results[0].partnerTaxAmount).toBe('14.00');
    expect(page.results[0].partnerAmountPaid).toBe('107.33');
    expect(page.results[0].partnerActualPrice).toBe('100.00');
    expect(page.results[0].partnerDiscountAmount).toBe('6.67');
    expect(page.results[0].coupons[0].partnerDiscountAmount).toBe('6.67');
  });

  it('downloads the CSV with the same filters but no paging, named by the server', async () => {
    const blob = new Blob(['x']);
    get.mockResolvedValue({
      data: blob,
      headers: { 'content-disposition': 'attachment; filename="payments_orders_TPA.csv"' },
    });

    const result = await downloadPaymentsCsv('orders', {
      org: 'TPA', search: 'buyer', page: 3, pageSize: 10, ordering: '-order_date',
    });

    expect(get).toHaveBeenCalledWith(`${BASE}/orders/csv/`, {
      params: { org: 'TPA', search: 'buyer', ordering: '-order_date' },
      responseType: 'blob',
    });
    expect(result.blob).toBe(blob);
    expect(result.filename).toBe('payments_orders_TPA.csv');
  });

  it('asks for the CSV in the given language', async () => {
    get.mockResolvedValue({ data: new Blob(['x']), headers: {} });

    await downloadPaymentsCsv('orders', {}, 'ar');

    expect(get).toHaveBeenCalledWith(`${BASE}/orders/csv/`, {
      params: { export_language: 'ar' },
      responseType: 'blob',
      headers: { 'Accept-Language': 'ar' },
    });
  });

  it('names the CSV itself when the server header is not readable', async () => {
    get.mockResolvedValue({ data: new Blob(['x']), headers: {} });

    const result = await downloadPaymentsCsv('orders', { startDate: '2026-09-01', org: 'TPA' });

    expect(result.filename).toBe('payments_orders_2026-09-01_TPA.csv');
  });

  const listPage = (row: Record<string, unknown>) => ({
    data: {
      pagination: {
        count: 1, num_pages: 1, next: null, previous: null,
      },
      results: [row],
    },
  });

  describe('query params', () => {
    it('keeps a 0, which is a real value, and drops undefined and empty strings', async () => {
      get.mockResolvedValue(listPage({}));

      await getPaymentOrders({
        page: 0, search: '', org: undefined, coupon: 'with',
      });

      expect(get).toHaveBeenCalledWith(`${BASE}/orders/`, {
        params: { page: 0, coupon: 'with' },
      });
    });

    it('does not drop a NaN: it is sent so the backend refuses it instead of the list silently widening', async () => {
      get.mockResolvedValue(listPage({}));

      await getPaymentOrders({ page: Number('abc') });

      const { params } = get.mock.calls[0][1];
      expect(Object.keys(params)).toEqual(['page']);
      expect(Number.isNaN(params.page)).toBe(true);
    });
  });

  describe('CSV download', () => {
    const download = (headers: Record<string, string>) => {
      get.mockResolvedValue({ data: new Blob(['x']), headers });
      return downloadPaymentsCsv('orders', {});
    };

    it('reads an unquoted filename', async () => {
      expect((await download({ 'content-disposition': 'attachment; filename=orders_2026-09-30.csv' })).filename)
        .toBe('orders_2026-09-30.csv');
    });

    it('reads a quoted filename that comes with a filename* one', async () => {
      const header = 'attachment; filename="orders_2026-09-30.csv"; filename*=UTF-8\'\'orders_2026-09-30.csv';

      expect((await download({ 'content-disposition': header })).filename).toBe('orders_2026-09-30.csv');
    });

    it('falls back to its own name when only a filename* is given, which it does not parse', async () => {
      const header = 'attachment; filename*=UTF-8\'\'orders_2026-09-30.csv';

      expect((await download({ 'content-disposition': header })).filename).toBe('payments_orders.csv');
    });

    it('falls back to its own name when the headers are missing altogether', async () => {
      get.mockResolvedValue({ data: new Blob(['x']) });

      expect((await downloadPaymentsCsv('orders', { org: 'TPA' })).filename).toBe('payments_orders_TPA.csv');
    });

    it('rejects with the http error when the server refuses, so the caller can say so', async () => {
      // With responseType blob, axios hands an error body back as a Blob too.
      const refusal = Object.assign(new Error('Request failed with status code 400'), {
        response: { status: 400, data: new Blob(['{"detail":"bad"}']) },
      });
      get.mockRejectedValue(refusal);

      await expect(downloadPaymentsCsv('orders', { startDate: '2026-09-01' })).rejects.toBe(refusal);
    });
  });
});

describe('subscription grants api', () => {
  it('lists the packages', async () => {
    get.mockResolvedValue({ data: { packages: [{ package_id: 812, name: 'Yearly' }] } });
    expect(await getSubscriptionPackages()).toEqual([{ packageId: 812, name: 'Yearly' }]);
    expect(get).toHaveBeenCalledWith(`${BASE}/subscriptions/packages/`);
  });

  it('posts a grant and camelCases the results', async () => {
    post.mockResolvedValue({ data: { results: [{ email: 'a@example.com', missing_in_lms: true, ends_at: null }] } });
    const results = await grantSubscriptions({ packageId: 812, emails: 'a@example.com', reason: 'Sponsored' });
    expect(post).toHaveBeenCalledWith(`${BASE}/subscriptions/grants/`, {
      package_id: 812, emails: 'a@example.com', reason: 'Sponsored',
    });
    expect(results).toEqual([{ email: 'a@example.com', missingInLms: true, endsAt: null }]);
  });

  it('posts a revoke', async () => {
    post.mockResolvedValue({ data: {} });
    await revokeSubscription({ id: 4, reason: 'By mistake' });
    expect(post).toHaveBeenCalledWith(`${BASE}/subscriptions/4/revoke/`, { reason: 'By mistake' });
  });

  it('rebuilds the list and the tiles with their own filters', async () => {
    get.mockResolvedValue({ data: {} });
    await forceRefreshSubscriptions({ startDate: '2026-09-01', status: 'active', page: 2 });
    expect(get).toHaveBeenCalledWith(`${BASE}/subscriptions/`, {
      params: {
        start_date: '2026-09-01', status: 'active', page: 2, force_refresh: 1,
      },
    });
    expect(get).toHaveBeenCalledWith(`${BASE}/subscriptions/summary/`, {
      params: { start_date: '2026-09-01', force_refresh: 1 },
    });
    expect(get).toHaveBeenCalledTimes(2);
  });
});
