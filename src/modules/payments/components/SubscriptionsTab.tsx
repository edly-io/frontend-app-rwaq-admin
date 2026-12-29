/**
 * Subscriptions — one row per Rwaq subscription paid or granted in the date range, with KPI tiles.
 *
 * Subscription payments are not part of the other tabs: they are all Rwaq's, with no partner
 * share. An admin grant lists the subscription but carries no amounts.
 */
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button } from '@openedx/paragon';
import { defineMessages, useIntl } from '@edx/frontend-platform/i18n';
import AdminDataTable from '@src/components/AdminDataTable';
import type { ColumnDef } from '@src/components/AdminDataTable';
import ErrorState from '@src/components/ErrorState';
import SearchFilterBar from '@src/components/SearchFilterBar';
import type { AppliedChip } from '@src/components/SearchFilterBar';
import { getErrorStatus } from '@src/data/httpError';
import {
  usePaymentOrders, usePaymentSubscriptions, useRefreshSubscriptions, useSubscriptionsSummary,
} from '../data/hooks';
import type { SubscriptionRow, SubscriptionStatus } from '../data/types';
import grantMessages from '../grantMessages';
import paymentMessages from '../messages';
import GrantSubscriptionModal from './GrantSubscriptionModal';
import PaymentKpi from './PaymentKpi';
import RevokeGrantModal from './RevokeGrantModal';
import {
  CsvButton, DateFilter, DetailTable, MoneyCell, MoneyTd, PAGE_SIZE, TabCard, TabHeading, formatDateTime,
  listScope, tablePagination, useDateRange, useListState,
} from './shared';

const DEFAULT_ORDERING = '-starts_at';
const STATUSES: SubscriptionStatus[] = ['active', 'cancelled', 'expired', 'revoked'];
/** Chip colour of each status: green while live, amber when cancelled but not ended, grey or red when over. */
const STATUS_VARIANT: Record<SubscriptionStatus, string> = {
  active: 'success', cancelled: 'warning', expired: 'light', revoked: 'danger',
};
/** How many payments an expanded row lists before it links to the full history. */
const PAYMENTS_SHOWN = 5;

const messages = defineMessages({
  title: { id: 'rwaq.admin.payments.subscriptions.title', defaultMessage: 'Subscriptions' },
  info: {
    id: 'rwaq.admin.payments.subscriptions.info',
    defaultMessage: 'Rwaq subscriptions paid or granted in the date range. All subscription sales are Rwaq\'s.',
  },
  how: {
    id: 'rwaq.admin.payments.subscriptions.how',
    defaultMessage: 'Amounts count WordPress payments in the range. Admin grants are listed but carry no amounts.',
  },
  search: { id: 'rwaq.admin.payments.subscriptions.search', defaultMessage: 'Search by full name, username or email' },
  statusLabel: { id: 'rwaq.admin.payments.subscriptions.status', defaultMessage: 'Status' },
  statusAll: { id: 'rwaq.admin.payments.subscriptions.status-all', defaultMessage: 'All statuses' },
  active: { id: 'rwaq.admin.payments.subscriptions.status.active', defaultMessage: 'Active' },
  cancelled: { id: 'rwaq.admin.payments.subscriptions.status.cancelled', defaultMessage: 'Cancelled' },
  expired: { id: 'rwaq.admin.payments.subscriptions.status.expired', defaultMessage: 'Expired' },
  revoked: { id: 'rwaq.admin.payments.subscriptions.status.revoked', defaultMessage: 'Revoked' },
  colSubscriptionId: { id: 'rwaq.admin.payments.subscriptions.col.subscriptionId', defaultMessage: 'Subscription ID' },
  colLearner: { id: 'rwaq.admin.payments.subscriptions.col.learner', defaultMessage: 'Learner' },
  colPlan: { id: 'rwaq.admin.payments.subscriptions.col.plan', defaultMessage: 'Plan' },
  colSource: { id: 'rwaq.admin.payments.subscriptions.col.source', defaultMessage: 'Source' },
  colStatus: { id: 'rwaq.admin.payments.subscriptions.col.status', defaultMessage: 'Status' },
  colStarts: { id: 'rwaq.admin.payments.subscriptions.col.starts', defaultMessage: 'Starts (UTC)' },
  colEnds: { id: 'rwaq.admin.payments.subscriptions.col.ends', defaultMessage: 'Ends (UTC)' },
  colPayments: { id: 'rwaq.admin.payments.subscriptions.col.payments', defaultMessage: 'Payments' },
  colNetSales: { id: 'rwaq.admin.payments.subscriptions.col.netSales', defaultMessage: 'Net sales (SAR)' },
  colVat: { id: 'rwaq.admin.payments.subscriptions.col.vat', defaultMessage: 'VAT (SAR)' },
  colCollected: { id: 'rwaq.admin.payments.subscriptions.col.collected', defaultMessage: 'Total collected (SAR)' },
  colDiscounts: { id: 'rwaq.admin.payments.subscriptions.col.discounts', defaultMessage: 'Discounts (SAR)' },
  monthly: { id: 'rwaq.admin.payments.subscriptions.plan.monthly', defaultMessage: 'Monthly' },
  yearly: { id: 'rwaq.admin.payments.subscriptions.plan.yearly', defaultMessage: 'Yearly' },
  wordpress: { id: 'rwaq.admin.payments.subscriptions.source.wordpress', defaultMessage: 'WordPress' },
  admin: { id: 'rwaq.admin.payments.subscriptions.source.admin', defaultMessage: 'Admin' },
  kpiTotal: { id: 'rwaq.admin.payments.subscriptions.kpi.total', defaultMessage: 'Total subscriptions' },
  kpiActive: { id: 'rwaq.admin.payments.subscriptions.kpi.active', defaultMessage: 'Active subscriptions' },
  kpiExpired: { id: 'rwaq.admin.payments.subscriptions.kpi.expired', defaultMessage: 'Expired subscriptions' },
  kpiCancelled: { id: 'rwaq.admin.payments.subscriptions.kpi.cancelled', defaultMessage: 'Cancelled subscriptions' },
  infoTotal: {
    id: 'rwaq.admin.payments.subscriptions.kpi.total-info',
    defaultMessage: 'All subscriptions today: active, expired and cancelled. Revoked ones are not counted. A count as of today, not affected by the period.',
  },
  infoActive: {
    id: 'rwaq.admin.payments.subscriptions.kpi.active-info',
    defaultMessage: 'Subscriptions with access today that the learner has not cancelled. A count as of today, not affected by the period.',
  },
  infoExpired: {
    id: 'rwaq.admin.payments.subscriptions.kpi.expired-info',
    defaultMessage: 'Subscriptions whose end date has passed. A count as of today, not affected by the period.',
  },
  infoCancelled: {
    id: 'rwaq.admin.payments.subscriptions.kpi.cancelled-info',
    defaultMessage: 'Subscriptions the learner cancelled that still have access until their end date. A count as of today, not affected by the period.',
  },
  sortStartsDesc: { id: 'rwaq.admin.payments.subscriptions.sort.starts-desc', defaultMessage: 'Starts, latest first' },
  sortStartsAsc: { id: 'rwaq.admin.payments.subscriptions.sort.starts-asc', defaultMessage: 'Starts, earliest first' },
  sortEndsDesc: { id: 'rwaq.admin.payments.subscriptions.sort.ends-desc', defaultMessage: 'Ends, latest first' },
  sortEndsAsc: { id: 'rwaq.admin.payments.subscriptions.sort.ends-asc', defaultMessage: 'Ends, earliest first' },
  sortNetDesc: { id: 'rwaq.admin.payments.subscriptions.sort.net', defaultMessage: 'Net sales, highest first' },
  sortCollectedDesc: { id: 'rwaq.admin.payments.subscriptions.sort.collected', defaultMessage: 'Total collected, highest first' },
  sortLearner: { id: 'rwaq.admin.payments.subscriptions.sort.learner', defaultMessage: 'Learner A to Z' },
  sortLabel: { id: 'rwaq.admin.payments.subscriptions.sort.label', defaultMessage: 'Sort by' },
  chipSearch: { id: 'rwaq.admin.payments.subscriptions.chip.search', defaultMessage: 'Search: {term}' },
  chipStatus: { id: 'rwaq.admin.payments.subscriptions.chip.status', defaultMessage: 'Status: {status}' },
  colPeriod: { id: 'rwaq.admin.payments.subscriptions.col.period', defaultMessage: 'Period' },
  reasonTitle: { id: 'rwaq.admin.payments.subscriptions.reason-title', defaultMessage: 'Reason' },
  paymentsTitle: { id: 'rwaq.admin.payments.subscriptions.payments-title', defaultMessage: 'Latest payments' },
  noPayments: { id: 'rwaq.admin.payments.subscriptions.no-payments', defaultMessage: 'No payments.' },
  viewAllPayments: { id: 'rwaq.admin.payments.subscriptions.view-all', defaultMessage: 'View all payments' },
  paymentsError: { id: 'rwaq.admin.payments.subscriptions.payments-error', defaultMessage: 'Could not load payments.' },
  errorTitle: { id: 'rwaq.admin.payments.subscriptions.error', defaultMessage: 'Could not load subscriptions' },
});

/** The latest payments of one subscription, loaded when its row is opened. */
const SubscriptionPayments = ({ subscription, onRevoke }: {
  subscription: SubscriptionRow;
  onRevoke: (subscription: SubscriptionRow) => void;
}) => {
  const intl = useIntl();
  // A paid subscription is ended on WordPress, never here.
  const canRevoke = subscription.source === 'admin' && ['active', 'cancelled'].includes(subscription.status);
  const { data, isLoading, isError } = usePaymentOrders({
    subscription: subscription.id, ordering: '-order_date', page: 1, pageSize: PAYMENTS_SHOWN,
  });
  const orders = data?.results ?? [];

  let body;
  if (isError) {
    body = <p className="text-muted mb-0">{intl.formatMessage(messages.paymentsError)}</p>;
  } else if (!isLoading && orders.length === 0) {
    body = <p className="text-muted mb-0">{intl.formatMessage(messages.noPayments)}</p>;
  } else {
    body = (
      <table className="table table-sm mb-2">
        <thead>
          <tr>
            <th>{intl.formatMessage(paymentMessages.colOrder)}</th>
            <th>{intl.formatMessage(paymentMessages.colDate)}</th>
            <th>{intl.formatMessage(paymentMessages.colPaid)}</th>
            <th>{intl.formatMessage(messages.colPeriod)}</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const item = order.items.find((candidate) => candidate.subscriptionId === subscription.id);
            return (
              <tr key={order.id}>
                <td>{order.wordpressOrderId ?? intl.formatMessage(paymentMessages.adminOrder, { id: order.id })}</td>
                <td>{formatDateTime(order.orderDate, intl.locale)}</td>
                <MoneyTd value={item?.amountPaid ?? order.amountPaid} />
                <td>
                  {item?.periodStartsAt && item.periodEndsAt
                    ? `${formatDateTime(item.periodStartsAt, intl.locale)} – ${formatDateTime(item.periodEndsAt, intl.locale)}`
                    : ''}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  return (
    <DetailTable>
      {subscription.grantId && (
        <>
          <h4 className="rwaq-section-title">{intl.formatMessage(grantMessages.grantId)}</h4>
          <p><bdi>{subscription.grantId}</bdi></p>
        </>
      )}
      {subscription.reason && (
        <>
          <h4 className="rwaq-section-title">{intl.formatMessage(messages.reasonTitle)}</h4>
          <p>{subscription.reason}</p>
        </>
      )}
      <h4 className="rwaq-section-title">{intl.formatMessage(messages.paymentsTitle)}</h4>
      {body}
      <Link to={`/payments?tab=orders&subscription=${subscription.id}`}>
        {intl.formatMessage(messages.viewAllPayments)}
      </Link>
      {canRevoke && (
        <div className="mt-3">
          <Button variant="outline-danger" size="sm" onClick={() => onRevoke(subscription)}>
            {intl.formatMessage(grantMessages.revokeOpen)}
          </Button>
        </div>
      )}
    </DetailTable>
  );
};

const SubscriptionsTab = () => {
  const intl = useIntl();
  const dates = useDateRange();
  const params = { startDate: dates.startDate, endDate: dates.endDate };
  const list = useListState(DEFAULT_ORDERING, { status: '' }, listScope('', dates.startDate, dates.endDate));
  const status = list.filters.status as SubscriptionStatus | '';
  const listParams = {
    ...params, status, search: list.search || undefined, ordering: list.ordering, page: list.page, pageSize: PAGE_SIZE,
  };
  const {
    data, isLoading, isPlaceholderData, isError, error, refetch,
  } = usePaymentSubscriptions(listParams);
  const { data: summary, isLoading: summaryLoading, isError: summaryError } = useSubscriptionsSummary(params);
  const refresh = useRefreshSubscriptions(listParams);
  // A "Grant subscription" button elsewhere in the panel lands here with the dialog open.
  const location = useLocation();
  const navigate = useNavigate();
  const opensGrant = Boolean(location.state?.openGrant);
  const [isGranting, setIsGranting] = useState(opensGrant);
  useEffect(() => {
    // Used once: the browser keeps this state, so a reload would open the dialog again.
    if (opensGrant) { navigate({ search: location.search }, { replace: true }); }
  }, [opensGrant, location.search, navigate]);
  const [revoking, setRevoking] = useState<SubscriptionRow | null>(null);

  // A plan, source or status this page has no text for shows as sent instead of throwing.
  const label = (key: string) => (key in messages
    ? intl.formatMessage(messages[key as keyof typeof messages])
    : key);
  const count = (value: number | undefined) => (
    value !== undefined && !summaryError ? value.toLocaleString(intl.locale) : null
  );

  const sortOptions = [
    { value: '-starts_at', label: label('sortStartsDesc') },
    { value: 'starts_at', label: label('sortStartsAsc') },
    { value: '-ends_at', label: label('sortEndsDesc') },
    { value: 'ends_at', label: label('sortEndsAsc') },
    { value: '-net_sales', label: label('sortNetDesc') },
    { value: '-total_collected', label: label('sortCollectedDesc') },
    { value: 'learner', label: label('sortLearner') },
  ];

  const chips: AppliedChip[] = [];
  if (list.search) {
    chips.push({
      key: 'search', label: intl.formatMessage(messages.chipSearch, { term: list.search }), onRemove: () => list.setSearch(''),
    });
  }
  if (status) {
    chips.push({
      key: 'status',
      label: intl.formatMessage(messages.chipStatus, { status: label(status) }),
      onRemove: () => list.setFilter('status', ''),
    });
  }

  const columns: ColumnDef<SubscriptionRow>[] = [
    { label: label('colSubscriptionId'), key: 'subscriptionId', renderCell: (_value, row) => row.subscriptionId || '—' },
    {
      label: label('colLearner'),
      key: 'learner',
      renderCell: (_value, row) => (
        <div className="min-width-0">
          {row.fullName && <div className="rwaq-user-cell__name" title={row.fullName}>{row.fullName}</div>}
          <div className={row.fullName ? 'rwaq-user-cell__meta' : 'rwaq-user-cell__name'} title={row.learner}>
            {row.learner}
          </div>
          <div className="rwaq-user-cell__meta" title={row.email}>{row.email}</div>
        </div>
      ),
    },
    { label: label('colPlan'), key: 'plan', renderCell: (_value, row) => label(row.plan) },
    {
      label: label('colStatus'),
      key: 'status',
      renderCell: (_value, row) => <Badge variant={STATUS_VARIANT[row.status] ?? 'light'}>{label(row.status)}</Badge>,
    },
    { label: label('colStarts'), key: 'startsAt', renderCell: (_value, row) => formatDateTime(row.startsAt, intl.locale) },
    { label: label('colEnds'), key: 'endsAt', renderCell: (_value, row) => formatDateTime(row.endsAt, intl.locale) },
    { label: label('colPayments'), key: 'payments' },
    { label: label('colNetSales'), key: 'netSales', renderCell: (value) => <MoneyCell value={value as string} /> },
    { label: label('colVat'), key: 'tax', renderCell: (value) => <MoneyCell value={value as string} /> },
    { label: label('colCollected'), key: 'totalCollected', renderCell: (value) => <MoneyCell value={value as string} strong /> },
    { label: label('colDiscounts'), key: 'discounts', renderCell: (value) => <MoneyCell value={value as string} /> },
    { label: label('colSource'), key: 'source', renderCell: (_value, row) => <Badge variant="light">{label(row.source)}</Badge> },
  ];

  return (
    <TabCard>
      <TabHeading
        title={label('title')}
        info={label('info')}
        how={label('how')}
        action={(
          <Button onClick={() => setIsGranting(true)}>
            {intl.formatMessage(grantMessages.open)}
          </Button>
        )}
      />

      <div className="rwaq-payment-grid rwaq-payment-grid--fit mb-3">
        <PaymentKpi
          label={label('kpiTotal')}
          value={count(summary?.total)}
          info={label('infoTotal')}
          isLoading={summaryLoading}
        />
        <PaymentKpi
          label={label('kpiActive')}
          value={count(summary?.active)}
          info={label('infoActive')}
          isLoading={summaryLoading}
        />
        <PaymentKpi
          label={label('kpiExpired')}
          value={count(summary?.expired)}
          info={label('infoExpired')}
          isLoading={summaryLoading}
        />
        <PaymentKpi
          label={label('kpiCancelled')}
          value={count(summary?.cancelled)}
          info={label('infoCancelled')}
          isLoading={summaryLoading}
        />
      </div>

      <SearchFilterBar
        searchTerm={list.search}
        onSearch={list.setSearch}
        searchPlaceholder={label('search')}
        filterGroups={[
          {
            id: 'status',
            label: label('statusLabel'),
            value: status,
            options: [
              { value: '', label: label('statusAll') },
              ...STATUSES.map((value) => ({ value, label: label(value) })),
            ],
            onChange: (value: string) => list.setFilter('status', value),
          },
          {
            id: 'ordering',
            label: label('sortLabel'),
            value: list.ordering,
            options: sortOptions,
            onChange: list.setOrdering,
          },
        ]}
        appliedChips={chips}
        onClearAll={() => { list.clearAll(); dates.setRange(); }}
        actions={(
          <>
            <DateFilter range={dates} />
            <CsvButton report="subscriptions" params={listParams} />
          </>
        )}
      />
      {isError ? (
        <ErrorState
          statusCode={getErrorStatus(error) || undefined}
          title={label('errorTitle')}
          onRetry={() => refetch()}
        />
      ) : (
        <AdminDataTable
          columns={columns}
          data={data?.results ?? []}
          isLoading={isLoading || isPlaceholderData}
          caption={label('title')}
          pagination={tablePagination(data, list.page, list.setPage)}
          renderRowSubComponent={(row) => <SubscriptionPayments subscription={row} onRevoke={setRevoking} />}
        />
      )}
      {isGranting && <GrantSubscriptionModal onClose={() => setIsGranting(false)} onChanged={refresh} />}
      {revoking && (
        <RevokeGrantModal subscription={revoking} onClose={() => setRevoking(null)} onChanged={refresh} />
      )}
    </TabCard>
  );
};

export default SubscriptionsTab;
