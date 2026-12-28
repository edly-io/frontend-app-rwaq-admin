// ── Payments API types ───────────────────────────────────────────────────────
//
// camelCase above the API boundary; api.ts normalizes the snake_case wire
// format. Money comes as a decimal string ("1234.50") in SAR and stays a string
// until it is formatted, so no float rounding creeps in.

import type { PaginationMeta } from '@src/modules/courses/data/types';

export type { PaginationMeta };

/** Shared filters: the date range is on the order date, org is a short_name. */
export interface PaymentsParams {
  startDate?: string;
  endDate?: string;
  org?: string;
}

export interface ListParams extends PaymentsParams {
  search?: string;
  ordering?: string;
  page?: number;
  pageSize?: number;
}

export interface Paginated<Row> {
  pagination: PaginationMeta;
  results: Row[];
}

export type Granularity = 'day' | 'week' | 'month';

export interface SummaryParams extends PaymentsParams {
  granularity?: Granularity;
}

/** Orders and money of the course and program items, or of the subscription items, in a total or a period. */
export interface KindTotals {
  orders: number;
  gross: string;
  discounts: string;
  /** Net sales: after coupons, before VAT. */
  netSales: string;
  /** VAT collected. */
  tax: string;
  /** Net sales plus VAT: what learners paid. */
  totalCollected: string;
}

/** One day, Monday-started week or month of the series. Periods without orders are zero. */
export interface SeriesPoint {
  /** First day of the period, "2026-09-01". */
  period: string;
  orders: number;
  gross: string;
  discounts: string;
  netSales: string;
  tax: string;
  totalCollected: string;
  content: KindTotals;
  subscriptions: KindTotals;
}

/** GET /api/v1/admin/payments/summary/ */
export interface PaymentsSummary {
  gross: string;
  discounts: string;
  netSales: string;
  tax: string;
  totalCollected: string;
  orders: number;
  /** How many of the orders are admin enrollments (free grants). */
  adminEnrollments: number;
  items: number;
  /**
   * Course and program items. With the subscriptions its money adds up to the totals above,
   * but an order with both kinds counts in the orders of each.
   */
  content: KindTotals;
  subscriptions: KindTotals;
  granularity: Granularity;
  series: SeriesPoint[];
}

export type ContentType = 'course' | 'program';

/** What an order item is: content, or a subscription period. */
export type OrderItemType = ContentType | 'subscription';

export type CouponScope = 'product' | 'cart';

export type OrderSource = 'wordpress' | 'admin';
export type OrderStatus = 'pending' | 'completed' | 'payment_failed' | 'failed';

export interface OrderItem {
  type: OrderItemType;
  /** The course or program key. null for a subscription. */
  key: string | null;
  programUuid: string | null;
  title: string;
  org: string;
  actualPrice: string;
  discountAmount: string;
  netAmount: string;
  taxAmount: string;
  amountPaid: string;
  revokedAt: string | null;
  revokeReason: string;
  /** Set for a subscription item: the subscription, its plan and the period this payment bought. */
  subscriptionId: number | null;
  plan: 'monthly' | 'yearly' | null;
  periodStartsAt: string | null;
  periodEndsAt: string | null;
}

export interface OrderCoupon {
  code: string;
  scope: CouponScope;
  discountType: 'amount' | 'percentage';
  value: string;
  courseId: string | null;
  programKey: string | null;
  discountAmount: string;
  /** The part that fell on the chosen partner's items. null unless the list is narrowed to a partner. */
  partnerDiscountAmount: string | null;
}

export interface OrderRow {
  id: number;
  wordpressOrderId: string | null;
  source: OrderSource;
  status: OrderStatus;
  orderDate: string;
  paidVia: string;
  paymentMethod: string;
  currency: string;
  userId: number;
  username: string;
  fullName?: string;
  email: string;
  orderBy: string;
  actualPrice: string;
  discountTotal: string;
  netAmount: string;
  taxLabel: string;
  /** The rate WooCommerce charged, "15.00". null on orders saved before VAT. */
  taxRate: string | null;
  taxAmount: string;
  amountPaid: string;
  /**
   * Narrowed to a partner, `items` and `coupons` hold only that partner's part and these are the
   * totals of it. The order amounts above stay whole-order. null when the list is not narrowed to a partner.
   */
  partnerActualPrice: string | null;
  partnerDiscountAmount: string | null;
  partnerNetAmount: string | null;
  partnerTaxAmount: string | null;
  partnerAmountPaid: string | null;
  reason: string;
  /** The admin who enrolled the learner. null for WordPress orders. */
  enrolledBy: { id: number; username: string; email: string } | null;
  items: OrderItem[];
  coupons: OrderCoupon[];
}

export interface OrderListParams extends ListParams {
  source?: OrderSource;
  status?: OrderStatus;
  coupon?: 'with' | 'without';
  /** Only orders of content (courses and programs) or of subscriptions. */
  type?: 'content' | 'subscription';
  /** Only the payments and grants of this subscription. */
  subscription?: number;
}

export type SubscriptionStatus = 'active' | 'cancelled' | 'expired' | 'revoked';

export interface SubscriptionRow {
  id: number;
  /** WordPress subscription ID. The grant ID for an admin grant, empty for an admin subscription older than grants. */
  subscriptionId: string;
  /** The ID the LMS made for an admin grant, which WordPress revokes it by. Empty otherwise. */
  grantId?: string;
  learner: string;
  fullName?: string;
  email: string;
  plan: 'monthly' | 'yearly';
  source: 'wordpress' | 'admin';
  status: SubscriptionStatus;
  startsAt: string;
  endsAt: string;
  /** Why WordPress cancelled or revoked it. Empty while active. */
  reason: string;
  payments: number;
  netSales: string;
  tax: string;
  totalCollected: string;
  discounts: string;
}

export interface SubscriptionListParams extends ListParams {
  status?: SubscriptionStatus | '';
}

/** GET subscriptions/summary/ — what the tab's tiles show. */
export interface SubscriptionsSummary {
  netSales: string;
  tax: string;
  totalCollected: string;
  /** The subscriptions in each state today, whatever the date range. `total` is active + expired + cancelled. */
  total: number;
  active: number;
  expired: number;
  cancelled: number;
}

/** The lists with a csv/ twin. */
export type PaymentsReport = 'orders' | 'subscriptions';

/** A subscription product on WordPress that an admin can grant. */
export interface SubscriptionPackage {
  packageId: number;
  name: string;
  plan: 'monthly' | 'yearly';
  /** Current price before VAT. Never charged for a grant. */
  price: string;
  currency: string;
}

/** What happened to one learner. `unknown` means WordPress did not confirm, so they may have the subscription. */
export type GrantStatus = 'granted' | 'already_subscribed' | 'failed' | 'unknown';

/** One email of POST subscriptions/grants/. */
export interface GrantResult {
  email: string;
  username: string | null;
  status: GrantStatus;
  /** Why it failed. null for the other statuses. */
  code: string | null;
  /** The grant was made by an earlier attempt whose answer was lost. */
  recovered: boolean;
  /** Subscribed on WordPress, with no live subscription on the LMS. */
  missingInLms: boolean;
  plan: 'monthly' | 'yearly' | null;
  startsAt: string | null;
  endsAt: string | null;
}

export interface GrantPayload {
  packageId: number;
  /** Addresses separated by commas. */
  emails: string;
  reason: string;
}
