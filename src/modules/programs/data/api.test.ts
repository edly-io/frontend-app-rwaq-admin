import { getAuthenticatedHttpClient } from '@edx/frontend-platform/auth';
import { getLocale } from '@edx/frontend-platform/i18n';
import { bulkEnrollLearners, triggerProgramReport } from './api';

jest.mock('@edx/frontend-platform/auth', () => ({ getAuthenticatedHttpClient: jest.fn() }));
jest.mock('@edx/frontend-platform/i18n', () => ({ getLocale: jest.fn() }));
jest.mock('@src/data/utils', () => ({ getStudioApiUrl: (path: string) => `http://studio.local${path}` }));

it('uses the backend address for failures even when the pasted list contains non-ASCII spaces', async () => {
  const post = jest.fn().mockResolvedValue({
    data: {
      enrolled: [],
      already_enrolled: [],
      invited: [],
      failed: [{ index: 1, email: 'second@example.com', reason: 'Could not enroll learner' }],
      course_failures: [],
      notification_failures: [],
    },
  });
  (getAuthenticatedHttpClient as jest.Mock).mockReturnValue({ post });
  const result = await bulkEnrollLearners('program', 'first@example.com\u00a0second@example.com');
  expect(result.failed[0].email).toBe('second@example.com');
});

it('asks for the report in the language of the panel', async () => {
  const post = jest.fn().mockResolvedValue({ data: { task_id: 'task' } });
  (getAuthenticatedHttpClient as jest.Mock).mockReturnValue({ post });
  (getLocale as jest.Mock).mockReturnValue('en');
  await triggerProgramReport('program', 'learner_summary');
  expect(post.mock.calls[0][1]).toEqual({ report_type: 'learner_summary', export_language: 'en' });
  (getLocale as jest.Mock).mockReturnValue('ar');
  await triggerProgramReport('program', 'learner_summary');
  expect(post.mock.calls[1][1].export_language).toBe('ar');
});
