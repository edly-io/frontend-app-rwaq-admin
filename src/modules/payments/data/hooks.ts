/**
 * Payments analytics hooks.
 * Components import from this file only — never from api.ts directly.
 *
 * One query per list, so a tab only fetches when it is shown, and the KPI row
 * and chart paint without waiting on any table. A tab that is mounted but
 * hidden keeps its state and stops querying (see ActiveTabContext).
 */
import { useContext } from 'react';
import {
  keepPreviousData, useMutation, useQuery, useQueryClient,
} from '@tanstack/react-query';
import { logError } from '@edx/frontend-platform/logging';
import { appId } from '@src/constants';
import { userQueryKeys } from '@src/modules/users/data/hooks';
import { ActiveTabContext } from './activeTab';
import {
  downloadPaymentsCsv,
  forceRefreshSubscriptions,
  getPaymentOrders,
  getPaymentsSummary,
  getPaymentSubscriptions,
  getSubscriptionPackages,
  getSubscriptionsSummary,
  grantSubscriptions,
  revokeSubscription,
} from './api';
import type {
  ListParams,
  OrderListParams,
  PaymentsParams,
  PaymentsReport,
  SubscriptionListParams,
  SummaryParams,
} from './types';

export const paymentsQueryKeys = {
  all: [appId, 'payments'] as const,
  summary: (params: SummaryParams) => [...paymentsQueryKeys.all, 'summary', params] as const,
  list: (report: PaymentsReport, params: ListParams) => [...paymentsQueryKeys.all, report, params] as const,
};

/**
 * Options every list shares: keep the previous page on screen while the next
 * one loads (callers show their loading state while it is placeholder data),
 * and only query while this tab is the one shown.
 */
const useListOptions = () => ({
  placeholderData: keepPreviousData,
  enabled: useContext(ActiveTabContext),
});

/** KPI totals and the series over time. */
export const usePaymentsSummary = (params: SummaryParams = {}) => useQuery({
  queryKey: paymentsQueryKeys.summary(params),
  queryFn: () => getPaymentsSummary(params),
  ...useListOptions(),
});

export const usePaymentOrders = (params: OrderListParams) => useQuery({
  queryKey: paymentsQueryKeys.list('orders', params),
  queryFn: () => getPaymentOrders(params),
  ...useListOptions(),
});

export const usePaymentSubscriptions = (params: SubscriptionListParams) => useQuery({
  queryKey: paymentsQueryKeys.list('subscriptions', params),
  queryFn: () => getPaymentSubscriptions(params),
  ...useListOptions(),
});

export const useSubscriptionsSummary = (params: PaymentsParams = {}) => useQuery({
  queryKey: [...paymentsQueryKeys.all, 'subscriptions-summary', params],
  queryFn: () => getSubscriptionsSummary(params),
  ...useListOptions(),
});

/** Download a report's CSV with the given filters. */
export const useDownloadPaymentsCsv = () => useMutation({
  mutationFn: ({ report, params, language }: { report: PaymentsReport; params: ListParams; language?: string }) => (
    downloadPaymentsCsv(report, params, language)
  ),
});

/**
 * The packages an admin can grant. Asked again each time the dialog opens, and not repeated
 * here: the backend already repeats its call to WordPress.
 */
export const useSubscriptionPackages = () => useQuery({
  queryKey: [appId, 'subscription-packages'],
  queryFn: getSubscriptionPackages,
  staleTime: 0,
  gcTime: 0,
  retry: false,
  refetchOnWindowFocus: false,
});

/** Grant a package to one batch of learners. Refresh the tab after the last batch. */
export const useGrantSubscriptions = () => useMutation({ mutationFn: grantSubscriptions });

/** Revoke one grant. Refresh the tab after it. */
export const useRevokeSubscription = () => useMutation({ mutationFn: revokeSubscription });

/**
 * Show a grant or a revoke at once: rebuild the tab's data on the backend, then refetch every payments
 * query. The users are refetched too, because the enroll dialogs read each learner's subscription.
 */
export const useRefreshSubscriptions = (params: SubscriptionListParams) => {
  const queryClient = useQueryClient();
  return async () => {
    try {
      await forceRefreshSubscriptions(params);
    } catch (error) {
      // The change is saved. Without the refresh it shows within a minute.
      logError(error as Error);
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: paymentsQueryKeys.all }),
      queryClient.invalidateQueries({ queryKey: userQueryKeys.all }),
    ]);
  };
};
