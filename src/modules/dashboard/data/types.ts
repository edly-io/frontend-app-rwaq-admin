// ── Dashboard analytics types ────────────────────────────────────────────────
//
// camelCase above the API boundary; api.ts normalizes the snake_case wire
// format. Nullable fields are nullable on purpose and must not be coerced to
// zero — see the note on each one.

/**
 * Flags the server adds to a stored result (EDLYCSRWAQ-403). The four dashboard endpoints serve a
 * result stored in the background and never calculate it inside the request.
 */
export interface SnapshotFlags {
  /** The stored result is more than an hour old. */
  stale?: boolean;
  /** A background refresh is queued or running. */
  refreshing?: boolean;
}

/** One month of a time series. Series are zero-filled, so gaps never occur. */
export interface TrendPoint {
  period: string;
  value: number;
}

/** GET /api/v1/admin/analytics/summary/ */
export interface AnalyticsSummary extends SnapshotFlags {
  totalLearners: number;
  newRegistrationsThisMonth: number;
  newRegistrationsPreviousMonth: number;
  /** null in a platform's first month — there is no previous figure to compare. */
  newRegistrationsDeltaPct: number | null;
  totalCourses: number;
  runningCourses: number;
  /** null when courseware table isn't reachable from the API host (CMS context). */
  activeEnrollments: number | null;
  activePrograms: number;
  generatedAt: string;
}

/** GET /api/v1/admin/analytics/trends/ */
export interface AnalyticsTrends extends SnapshotFlags {
  months: number;
  /** 'month' for windows ≥ 30 days; 'day' for shorter ranges. */
  granularity: 'month' | 'day';
  enrollments: TrendPoint[];
  /** null when the certificates table isn't reachable from the API host. */
  certificates: TrendPoint[] | null;
  registrations: TrendPoint[];
  generatedAt: string;
}

/** Mutually exclusive course-run states. There is deliberately no Draft bucket. */
export interface CourseLifecycle {
  noDates: number;
  upcoming: number;
  running: number;
  ended: number;
}

/** Coverage and issuance, kept apart because certificates are optional per course. */
export interface CertificateSplit {
  totalCourses: number;
  coursesWithCertificate: number;
  coveragePct: number | null;
  /** null means certificates were unreadable, not that none were issued. */
  certificatesIssued: number | null;
  enrollmentsInCertificateCourses: number | null;
  issuancePct: number | null;
}

export interface ProgramFunnel {
  totalPrograms: number;
  activePrograms: number;
  enrollments: number;
  completions: number;
  completionPct: number | null;
  avgCoursesPerProgram: number | null;
}

export interface LegacyMigration {
  legacyAccounts: number;
  signedInAtLeastOnce: number;
  progressPct: number | null;
}

export interface EnrollmentMode {
  mode: string;
  count: number;
  sharePct: number | null;
}

export interface OrganizationRow {
  shortName: string;
  name: string;
  courses: number;
  enrollments: number;
  admins: number;
}

export interface TopCourse {
  courseId: string;
  displayName: string;
  enrollments: number;
}

export interface CatalogConcentration {
  totalEnrollments: number;
  topSharePct: number | null;
  courses: TopCourse[];
}

/** GET /api/v1/admin/analytics/breakdowns/ */
export interface AnalyticsBreakdowns extends SnapshotFlags {
  courseLifecycle: CourseLifecycle;
  certificates: CertificateSplit;
  programs: ProgramFunnel;
  legacyMigration: LegacyMigration;
  enrollmentModes: EnrollmentMode[];
  organizations: OrganizationRow[];
  catalogConcentration: CatalogConcentration;
  generatedAt: string;
}

/**
 * GET /api/v1/admin/analytics/platform-totals/
 *
 * All-time and platform-wide: the dashboard date range never applies. Counts
 * include deactivated and legacy accounts (staff and service accounts excluded).
 */
export interface PlatformTotals extends SnapshotFlags {
  totalUsers: number;
  /** Every enrollment ever, unenrollments included. */
  totalEnrollments: number;
  totalUnenrollments: number;
  /** Enrollments made before the end date of their course. Courses with no end date are in neither split. */
  enrolledBeforeEnd: number;
  enrolledAfterEnd: number;
  /** null when no course has ended. */
  averageEnrollmentsEndedCourses: number | null;
  /** null when no course has ended or certificates are unreadable. */
  averageCompletionsEndedCourses: number | null;
  /** null when no account holds an active enrollment. */
  averageCoursesPerActiveLearner: number | null;
  /** Certificates over enrollments in certificate-enabled courses. null when unreadable. */
  completionPct: number | null;
  generatedAt: string;
}

/** Shared query params. Every endpoint accepts an optional org scope. */
export interface AnalyticsParams {
  org?: string;
  months?: number;
  /** ISO date string: "2025-01-01". Sent as start_date on the wire via snakeCaseObject. */
  startDate?: string;
  /** ISO date string: "2025-12-31". Sent as end_date on the wire via snakeCaseObject. */
  endDate?: string;
  /** When true the backend skips its cache and recomputes fresh data. */
  forceRefresh?: boolean;
}
