/**
 * Give a subscription package to a list of learners, without payment.
 *
 * WordPress creates the subscription first and the LMS records it from the answer, so a lost
 * answer leaves a learner "not confirmed" rather than failed. The dialog stops at the first of
 * those, keeps one result per email, and "Try again" sends only the emails that are still open:
 * WordPress then returns the subscription it already made and the LMS records it.
 *
 * Mount it only while it is open: its state starts empty each time.
 */
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Form } from '@openedx/paragon';
import { logError } from '@edx/frontend-platform/logging';
import { useIntl } from '@edx/frontend-platform/i18n';
import FormModal from '@src/components/FormModal';
import { useGrantSubscriptions, useSubscriptionPackages } from '../data/hooks';
import type { GrantResult, GrantStatus } from '../data/types';
import messages, { failureMessages, refusalCode, refusalMessage } from '../grantMessages';
import { formatDateTime } from './shared';

/** Mirrors SubscriptionGrantSerializer.MAX_EMAILS on the backend. */
const MAX_EMAILS = 50;
/** Emails per request. Creating WordPress accounts is slow, and a short request is not cut by a proxy. */
const CHUNK_SIZE = 10;
const MAX_REASON = 1000;

/** `not_sent` exists only here: the run stopped before this email, or its request was refused. */
type RowStatus = GrantStatus | 'not_sent';
type Row = Partial<Omit<GrantResult, 'status'>> & { email: string; status: RowStatus };

/** The groups in the order they are shown, with the colour of each. */
const GROUPS: { status: RowStatus; variant: 'warning' | 'danger' | 'success' | 'info' }[] = [
  { status: 'unknown', variant: 'warning' },
  { status: 'not_sent', variant: 'warning' },
  { status: 'failed', variant: 'danger' },
  { status: 'granted', variant: 'success' },
  { status: 'already_subscribed', variant: 'info' },
];
const canRetry = (row: Row) => row.status === 'unknown' || row.status === 'not_sent';

/** Invisible direction marks that come along when an address is copied from Arabic text. */
const DIRECTION_MARKS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/** Mirrors the format check in the backend, which answers a malformed address on its own. */
const EMAIL_FORMAT = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Same split the backend applies, so the count and the batches match what it acts on. */
const splitEmails = (value: string): string[] => (
  [...new Set(value.replace(DIRECTION_MARKS, '').toLowerCase().split(/[,;،؛\s]+/).filter(Boolean))]
);

interface GrantSubscriptionModalProps {
  onClose: () => void;
  /** Called once after a run that sent something, to refresh the list behind the dialog. */
  onChanged: () => void;
}

const GrantSubscriptionModal = ({ onClose, onChanged }: GrantSubscriptionModalProps) => {
  const intl = useIntl();
  const packages = useSubscriptionPackages();
  const { mutateAsync } = useGrantSubscriptions();
  const [packageId, setPackageId] = useState('');
  const [emails, setEmails] = useState('');
  const [reason, setReason] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [isWarningClose, setIsWarningClose] = useState(false);
  const isRunning = useRef(false);
  const isClosed = useRef(false);

  // Closing the dialog, or leaving the page, stops the run after the request in progress.
  useEffect(() => {
    isClosed.current = false;
    return () => { isClosed.current = true; };
  }, []);

  const addresses = splitEmails(emails);
  const isOverMax = addresses.length > MAX_EMAILS;
  const invalidAddresses = addresses.filter((email) => !EMAIL_FORMAT.test(email));
  const retryable = (rows ?? []).filter(canRetry);
  const isBusy = progress !== null;
  const isDone = rows !== null && !isBusy && retryable.length === 0;
  const hasPackage = Boolean(packages.data?.some((item) => String(item.packageId) === packageId));
  const cannotSubmit = isBusy || !hasPackage
    || (rows === null && (addresses.length === 0 || isOverMax || invalidAddresses.length > 0 || !reason.trim()));

  /** Send *batch* ten at a time, and stop as soon as a request is refused or not confirmed. */
  const run = async (batch: string[]) => {
    isRunning.current = true;
    setError('');
    setProgress({ done: 0, total: batch.length });
    // An email that was not confirmed stays so until WordPress answers for it, whatever a retry does.
    const unconfirmed = new Set((rows ?? []).filter((row) => row.status === 'unknown').map((row) => row.email));
    const found = new Map<string, Row>(batch.map(
      (email) => [email, { email, status: unconfirmed.has(email) ? 'unknown' : 'not_sent' }],
    ));
    let isRefused = false;
    let isStopped = false;

    for (let start = 0; start < batch.length && !isStopped && !isClosed.current; start += CHUNK_SIZE) {
      const chunk = batch.slice(start, start + CHUNK_SIZE);
      try {
        // One request at a time: WordPress locks each learner, and the next request depends on this answer.
        // eslint-disable-next-line no-await-in-loop
        const results = await mutateAsync({
          packageId: Number(packageId), emails: chunk.join(','), reason: reason.trim(),
        });
        results.forEach((result) => found.set(result.email, result));
        isStopped = results.some((result) => result.status === 'unknown');
      } catch (requestError) {
        logError(requestError as Error);
        isStopped = true;
        const refusal = refusalMessage(requestError);
        if (refusal) {
          // Nothing was created by this request, so its emails keep the status they had.
          isRefused = start === 0;
          setError(intl.formatMessage(refusal));
          // Reload the packages, so that the admin picks one that still exists before trying again.
          if (refusalCode(requestError) === 'package_not_available') { packages.refetch(); }
        } else {
          chunk.forEach((email) => found.set(email, { email, status: 'unknown' }));
        }
      }
      setProgress({ done: Math.min(start + CHUNK_SIZE, batch.length), total: batch.length });
    }

    isRunning.current = false;
    setProgress(null);
    setIsWarningClose(false);
    // A second run replaces only the emails it sent.
    setRows((current) => [
      ...(current ?? []).filter((row) => !found.has(row.email)),
      ...found.values(),
    ]);
    if (!isRefused) { onChanged(); }
  };

  const handleSubmit = (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (isDone) {
      onClose();
    } else if (!cannotSubmit && !isRunning.current) {
      run(rows === null ? addresses : retryable.map((row) => row.email));
    }
  };

  const handleClose = () => {
    if (isBusy) { setIsWarningClose(true); } else { onClose(); }
  };

  const planLabel = (plan: string) => intl.formatMessage(
    plan === 'yearly' ? messages.yearly : messages.monthly,
  );

  /** What is said beside one email. */
  const details = (row: Row): string => {
    if (row.status === 'unknown') { return intl.formatMessage(messages.unknownHelp); }
    if (row.status === 'failed') {
      const code = row.code ?? '';
      return code in failureMessages && code !== 'other'
        ? intl.formatMessage(failureMessages[code as keyof typeof failureMessages])
        : intl.formatMessage(failureMessages.other, { code });
    }
    const date = row.endsAt ? formatDateTime(row.endsAt, intl.locale) : '';
    let text = '';
    if (date) {
      text = row.plan
        ? intl.formatMessage(messages.planEnds, { plan: planLabel(row.plan), date })
        : intl.formatMessage(messages.ends, { date });
    }
    if (row.missingInLms) { return [intl.formatMessage(messages.missingInLms), text].filter(Boolean).join(' '); }
    return row.recovered ? intl.formatMessage(messages.recovered, { details: text }) : text;
  };

  let packageField;
  if (packages.isLoading) {
    packageField = <p className="text-muted">{intl.formatMessage(messages.packagesLoading)}</p>;
  } else if (packages.isError) {
    packageField = (
      <Alert variant="danger">
        <p>{intl.formatMessage(refusalMessage(packages.error) ?? messages.packagesError)}</p>
        <Button variant="outline-primary" size="sm" disabled={packages.isFetching} onClick={() => packages.refetch()}>
          {intl.formatMessage(messages.packagesRetry)}
        </Button>
      </Alert>
    );
  } else if (!packages.data?.length) {
    packageField = <Alert variant="info">{intl.formatMessage(messages.packagesEmpty)}</Alert>;
  } else {
    packageField = (
      <Form.Group controlId="grant-package">
        <Form.Label>{intl.formatMessage(messages.packageLabel)}</Form.Label>
        <Form.Control
          as="select"
          value={hasPackage ? packageId : ''}
          disabled={isBusy}
          onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setPackageId(event.target.value)}
        >
          <option value="">{intl.formatMessage(messages.packageSelect)}</option>
          {packages.data.map((item) => (
            <option key={item.packageId} value={item.packageId}>
              {intl.formatMessage(messages.packageOption, {
                name: item.name, plan: planLabel(item.plan), price: item.price, currency: item.currency,
              })}
            </option>
          ))}
        </Form.Control>
      </Form.Group>
    );
  }

  let submitLabel = messages.submit;
  if (isDone) { submitLabel = messages.done; } else if (rows !== null) { submitLabel = messages.retry; }

  return (
    <FormModal
      title={intl.formatMessage(messages.title)}
      isOpen
      onClose={handleClose}
      onSubmit={handleSubmit}
      submitLabel={intl.formatMessage(submitLabel)}
      cancelLabel={intl.formatMessage(rows === null ? messages.cancel : messages.close)}
      isSubmitting={isBusy}
      isSubmitDisabled={!isDone && cannotSubmit}
      size="lg"
    >
      {isWarningClose && isBusy && (
        <Alert variant="warning">
          <p>{intl.formatMessage(messages.closeWarning)}</p>
          <Button variant="outline-danger" size="sm" onClick={onClose}>
            {intl.formatMessage(messages.closeAnyway)}
          </Button>
        </Alert>
      )}
      {error && <Alert variant="danger">{error}</Alert>}
      {progress && <p role="status">{intl.formatMessage(messages.progress, progress)}</p>}

      {rows === null && <p className="small text-muted">{intl.formatMessage(messages.help)}</p>}
      {!isDone && packageField}

      {rows === null && (
        <>
          <Form.Group controlId="grant-emails" isInvalid={isOverMax || invalidAddresses.length > 0}>
            <Form.Label>{intl.formatMessage(messages.emailsLabel)}</Form.Label>
            <Form.Control
              as="textarea"
              rows={6}
              dir="ltr"
              value={emails}
              disabled={isBusy}
              onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => setEmails(event.target.value)}
            />
            <div className="d-flex justify-content-between small text-muted mt-1">
              <span>{intl.formatMessage(messages.emailsHelp, { max: MAX_EMAILS })}</span>
              <span>{intl.formatMessage(messages.count, { count: addresses.length, max: MAX_EMAILS })}</span>
            </div>
            {invalidAddresses.length > 0 && (
              <Form.Control.Feedback type="invalid">
                {intl.formatMessage(messages.invalidFormat, {
                  emails: <bdi>{invalidAddresses.join(', ')}</bdi>,
                })}
              </Form.Control.Feedback>
            )}
            {isOverMax && (
              <Form.Control.Feedback type="invalid">
                {intl.formatMessage(messages.overMax, { max: MAX_EMAILS })}
              </Form.Control.Feedback>
            )}
          </Form.Group>
          <Form.Group controlId="grant-reason">
            <Form.Label>{intl.formatMessage(messages.reasonLabel)}</Form.Label>
            <Form.Control
              value={reason}
              maxLength={MAX_REASON}
              disabled={isBusy}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) => setReason(event.target.value)}
            />
            <Form.Control.Feedback>{intl.formatMessage(messages.reasonHelp)}</Form.Control.Feedback>
          </Form.Group>
        </>
      )}

      {rows !== null && GROUPS.map(({ status, variant }) => {
        const group = rows.filter((row) => row.status === status);
        if (group.length === 0) { return null; }
        const title = intl.formatMessage(messages[status], { count: group.length });
        return (
          <Alert key={status} variant={variant}>
            <div className="font-weight-bold mb-2">{title}</div>
            <ul className="mb-0 pl-3 small" aria-label={title}>
              {group.map((row) => (
                <li key={row.email}>
                  <bdi className="font-weight-bold">{row.email}</bdi>
                  {status !== 'not_sent' && <div>{details(row)}</div>}
                </li>
              ))}
            </ul>
          </Alert>
        );
      })}
    </FormModal>
  );
};

export default GrantSubscriptionModal;
