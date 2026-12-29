/**
 * Programs API — the ONLY file that should change when the backend evolves.
 * All components call the hooks in hooks.ts, never this file directly.
 *
 *   GET      /api/v1/admin/programs/
 *   GET|PATCH /api/v1/admin/programs/{uuid}/
 *   GET      /api/v1/admin/programs/{uuid}/courses/
 *   GET      /api/v1/admin/programs/{uuid}/learners/
 *
 * Host: Studio (CMS), not LMS — same host rule as every other admin module.
 * Authentication: Global Staff (IsGlobalStaff on every endpoint).
 *
 * Case: wire format is snake_case, the app is camelCase. Every response goes
 * through camelCaseObject; every request body/param through snakeCaseObject.
 */
import { camelCaseObject, snakeCaseObject } from '@edx/frontend-platform';
import { getAuthenticatedHttpClient } from '@edx/frontend-platform/auth';
import { getLocale } from '@edx/frontend-platform/i18n';
import { getStudioApiUrl } from '@src/data/utils';
import forceRefreshArgs from '@src/data/forceRefreshArgs';
import type {
  BulkEnrollResult,
  ProgramCourse,
  ProgramDetail,
  ProgramLearner,
  ProgramListParams,
  ProgramListResponse,
  ProgramListStats,
  ProgramPatch,
  ProgramStats,
  ProgramSubPage,
} from './types';
import type {
  ProgramReportTasksPage,
  ProgramReportType,
  TriggerProgramReportResponse,
} from './reportsTypes';

const getProgramsBaseUrl = () => getStudioApiUrl('/api/v1/admin/programs');

// ── List ───────────────────────────────────────────────────────────────────────

/** GET /api/v1/admin/programs/?search=&status=&org=&pricing=&is_hide=&is_featured=&ordering=&page=&page_size= */
export const getPrograms = async (params: ProgramListParams = {}): Promise<ProgramListResponse> => {
  const { data } = await getAuthenticatedHttpClient().get(`${getProgramsBaseUrl()}/`, {
    params: snakeCaseObject(params),
  });
  return camelCaseObject(data) as ProgramListResponse;
};

/** The list's CSV download: same filters, every row. */
export const getProgramsCsvUrl = () => `${getProgramsBaseUrl()}/csv/`;

// ── Detail ─────────────────────────────────────────────────────────────────────

/** GET /api/v1/admin/programs/{uuid}/ */
export const getProgram = async (uuid: string): Promise<ProgramDetail> => {
  const { data } = await getAuthenticatedHttpClient().get(`${getProgramsBaseUrl()}/${uuid}/`);
  return camelCaseObject(data) as ProgramDetail;
};

/** PATCH /api/v1/admin/programs/{uuid}/ — settings toggles and status only. */
export const updateProgram = async (uuid: string, patch: ProgramPatch): Promise<ProgramDetail> => {
  const { data } = await getAuthenticatedHttpClient().patch(
    `${getProgramsBaseUrl()}/${uuid}/`,
    snakeCaseObject(patch),
  );
  return camelCaseObject(data) as ProgramDetail;
};

// ── Courses ────────────────────────────────────────────────────────────────────

/** GET /api/v1/admin/programs/{uuid}/courses/?page=<n> */
export const getProgramCourses = async (uuid: string, page = 1): Promise<ProgramSubPage<ProgramCourse>> => {
  const { data } = await getAuthenticatedHttpClient().get(`${getProgramsBaseUrl()}/${uuid}/courses/`, {
    params: { page, page_size: 10 },
  });
  return camelCaseObject(data) as ProgramSubPage<ProgramCourse>;
};

// ── Learners ───────────────────────────────────────────────────────────────────

/** GET /api/v1/admin/programs/{uuid}/learners/?page=<n>&search=<term> */
/**
 * Enroll a list of learners into a program by email.
 *
 * `emails` is sent as the admin typed it — the backend splits on commas,
 * semicolons and newlines, lower-cases and de-duplicates, so the textarea
 * contents go across untouched.
 */
export const bulkEnrollLearners = async (
  uuid: string,
  emails: string,
  reason = '',
  autoEnroll = false,
  notify = false,
): Promise<BulkEnrollResult> => {
  // reason is kept on the 0-price order recorded for each learner of a paid program.
  const { data } = await getAuthenticatedHttpClient().post(
    `${getProgramsBaseUrl()}/${uuid}/bulk-enroll/`,
    {
      emails, reason, auto_enroll: autoEnroll, notify,
    },
  );
  // Only map indices to addresses when JavaScript and Python parsing agree.
  const addresses = /^[\x20-\x7e\t\r\n]*$/.test(emails)
    ? [...new Set(emails.toLowerCase().split(/[,;،؛\s]+/).filter(Boolean))] : [];
  const addressFor = (index: number) => addresses[index] ?? `#${index + 1}`;
  const result = camelCaseObject(data) as Omit<BulkEnrollResult, 'failed' | 'courseFailures' | 'notificationFailures'> & {
    failed: { index: number; email?: string; reason: string }[];
    courseFailures: { index: number; email?: string; courseId: string; reason: string }[];
    notificationFailures: { index: number; email?: string }[];
  };
  return {
    ...result,
    failed: (result.failed ?? []).map((item) => ({ ...item, email: item.email ?? addressFor(item.index) })),
    courseFailures: (result.courseFailures ?? []).map((item) => ({
      ...item, email: item.email ?? addressFor(item.index),
    })),
    notificationFailures: (result.notificationFailures ?? []).map((item) => ({
      ...item, email: item.email ?? addressFor(item.index),
    })),
  };
};

/**
 * DELETE {uuid}/learners/{userId}/ — unenrolls the learner from the program and
 * its courses, and marks their order revoked. A WordPress buyer can still rejoin.
 *
 * The reason travels in the body, like the course unenroll: in the URL it would
 * land in access logs next to the learner's identity.
 */
export const unenrollProgramLearner = async (
  uuid: string,
  userId: number,
  reason: string,
): Promise<void> => {
  await getAuthenticatedHttpClient().delete(
    `${getProgramsBaseUrl()}/${uuid}/learners/${userId}/`,
    { data: { reason } },
  );
};

export const getProgramLearners = async (
  uuid: string,
  page = 1,
  search = '',
): Promise<ProgramSubPage<ProgramLearner>> => {
  const { data } = await getAuthenticatedHttpClient().get(`${getProgramsBaseUrl()}/${uuid}/learners/`, {
    params: { page, page_size: 10, ...(search ? { search } : {}) },
  });
  return camelCaseObject(data) as ProgramSubPage<ProgramLearner>;
};

/** Cancel a pending invitation. */
export const cancelProgramInvite = async (uuid: string, inviteId: number): Promise<void> => {
  await getAuthenticatedHttpClient().delete(`${getProgramsBaseUrl()}/${uuid}/invites/${inviteId}/`);
};

// ── Report tasks ───────────────────────────────────────────────────────────────

/** GET /api/v1/admin/programs/{uuid}/report-tasks/?page=<n> */
export const fetchProgramReportTasks = async (
  uuid: string,
  page = 1,
): Promise<ProgramReportTasksPage> => {
  const { data } = await getAuthenticatedHttpClient().get(
    `${getProgramsBaseUrl()}/${uuid}/report-tasks/`,
    { params: { page, page_size: 10 } },
  );
  return camelCaseObject(data) as ProgramReportTasksPage;
};

/**
 * POST /api/v1/admin/programs/{uuid}/report-tasks/
 *
 * The file is written in the panel's language. The LMS swaps the request language for the account's saved one,
 * so the language travels in the body.
 */
export const triggerProgramReport = async (
  uuid: string,
  reportType: ProgramReportType,
): Promise<TriggerProgramReportResponse> => {
  const { data } = await getAuthenticatedHttpClient().post(
    `${getProgramsBaseUrl()}/${uuid}/report-tasks/`,
    snakeCaseObject({ reportType, exportLanguage: getLocale().split('-')[0] }),
  );
  return camelCaseObject(data) as TriggerProgramReportResponse;
};

// ── Stats ─────────────────────────────────────────────────────────────────────

/** GET /api/v1/admin/programs/stats/ — tiles and series of the Programs list strip. */
export const getProgramListStats = async (
  forceRefresh = false,
  startDate?: string,
  endDate?: string,
): Promise<ProgramListStats> => {
  const { data } = await getAuthenticatedHttpClient().get(
    `${getProgramsBaseUrl()}/stats/`,
    ...(startDate || endDate
      ? [{ params: { start_date: startDate, end_date: endDate, ...(forceRefresh ? { force_refresh: 1 } : {}) } }]
      : forceRefreshArgs(forceRefresh)),
  );
  return camelCaseObject(data) as ProgramListStats;
};

/** GET /api/v1/admin/programs/{uuid}/stats/ — tiles and series of one program. */
export const getProgramStats = async (
  uuid: string,
  forceRefresh = false,
  startDate?: string,
  endDate?: string,
): Promise<ProgramStats> => {
  const { data } = await getAuthenticatedHttpClient().get(
    `${getProgramsBaseUrl()}/${uuid}/stats/`,
    ...(startDate || endDate
      ? [{ params: { start_date: startDate, end_date: endDate, ...(forceRefresh ? { force_refresh: 1 } : {}) } }]
      : forceRefreshArgs(forceRefresh)),
  );
  return camelCaseObject(data) as ProgramStats;
};
