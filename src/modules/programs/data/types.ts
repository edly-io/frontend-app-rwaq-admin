// ── Programs API types ────────────────────────────────────────────────────────
//
// camelCase throughout: api.ts normalizes the snake_case wire format at the
// boundary. Enum *values* (status, filter slugs) stay as the backend defines.

export type ProgramStatus = 'draft' | 'active' | 'archived';

/** Pagination envelope from the program list response. */
export interface ProgramListPagination {
  next: string | null;
  previous: string | null;
  count: number;
  numPages: number;
}

/** Generic paginated response envelope for sub-resources (courses, learners).
 *  NamespacedPageNumberPagination nests metadata under a `pagination` key. */
export interface ProgramSubPage<T> {
  results: T[];
  invitedCount?: number;
  pagination: {
    count: number;
    numPages: number;
    next: string | null;
    previous: string | null;
  };
}

/** Paginated list response from GET /api/v1/admin/programs/ */
export interface ProgramListResponse {
  results: ProgramSummary[];
  pagination: ProgramListPagination;
}

/** Program row from the admin list endpoint. */
export interface ProgramSummary {
  uuid: string;
  programKey: string;
  name: string;
  cardImage: string | null;
  organization: string; // short_name
  organizationName: string | null; // full English name
  organizationLogo: string | null;
  organizationArabicName: string | null;
  programType: string | null; // program_type slug
  batch: string | null;
  status: ProgramStatus;
  isHide: boolean;
  isFeatured: boolean;
  totalCourses: number;
  totalEnrollments: number;
  startDate: string | null;
  endDate: string | null;
  created: string;
}

/** Full program detail from GET /api/v1/admin/programs/{uuid}/ */
export interface ProgramDetail extends ProgramSummary {
  programNumber: string | null;
  slug: string | null;
  description: string;
  longDescription: string;
  introVideoId: string | null;
  introVideoUrl: string | null;
  pricingCategory: ProgramPricingCategory;
  /** Decimal strings, not numbers, to avoid float rounding on money. */
  regularPrice: string | null;
  salePrice: string | null;
  /** Read-only, 2 decimals (e.g. "25.13"). null when there is no sale price. */
  discountPercentage: string | null;
  /** ISO 4217 code of the regular and sale price. */
  currency: string;
  /** VAT rate in percent ("15.00") for the price preview. The prices stay without VAT. */
  vatRate?: string | null;
  /** Tax name from WordPress ("" when none) shown after the rate. Empty falls back to the word VAT. */
  vatLabel?: string | null;
  /** When true, Studio shows this program's pricing read-only. Settable only from here. */
  modified: string;
}

/** Mirrors rwaq_features.programs.models.Program.PRICING_CATEGORY_CHOICES. */
export type ProgramPricingCategory = 'is_free' | 'is_paid' | 'is_part_of_subscription' | 'is_enrollment_code';

/** One row of GET /api/v1/admin/programs/{uuid}/courses/ */
export interface ProgramCourse {
  courseId: string;
  courseName: string | null;
  courseOrg: string | null;
  courseImage: string | null;
  created: string;
}

/** One row of GET /api/v1/admin/programs/{uuid}/learners/ */
export interface ProgramLearner {
  id: number;
  email: string;
  name: string;
  enrollmentDate: string | null;
  completionDate: string | null;
  isActive: boolean;
  status?: 'enrolled' | 'invited';
  courseFailures?: string[];
}

/** Sortable ordering values for the program list. */
export type ProgramOrdering =
  | 'name' | '-name'
  | 'created' | '-created'
  | '-total_enrollments'
  | '-total_courses'
  | 'start_date' | '-start_date'
  | 'organization' | '-organization'
  | 'status' | '-status';

/**
 * Query params for GET /api/v1/admin/programs/
 * Separate params so they can be combined (e.g. status=active + is_hide=true).
 * Per discovery plan §3.1 and §6.
 */
export type ProgramPricingFilter = 'free' | 'paid' | 'subscription' | 'enrollment_code';

export interface ProgramListParams {
  search?: string;
  /** draft | active | archived */
  status?: ProgramStatus;
  /** Filter by organization short_name */
  org?: string;
  /** The program's type. */
  pricing?: ProgramPricingFilter;
  /** true = hidden only, false = visible only */
  isHide?: boolean;
  /** true = featured only */
  isFeatured?: boolean;
  ordering?: ProgramOrdering;
  page?: number;
  pageSize?: number;
}

/** Fields that can be patched on a program from the admin panel. */
export interface ProgramPatch {
  status?: ProgramStatus;
  isHide?: boolean;
  isFeatured?: boolean;
  name?: string;
  description?: string;
  longDescription?: string;
  pricingCategory?: ProgramPricingCategory;
  regularPrice?: string | null;
  salePrice?: string | null;
}

/** One address the bulk-enroll call could act on. */
export interface BulkEnrollRow {
  email: string;
  username: string;
}

/** One address it could not, with the reason to show the admin. */
export interface BulkEnrollFailure {
  email: string;
  reason: string;
  /** Set for a subscription program: `no_subscription` or `no_account`. */
  code?: string;
}

/** A course a learner was enrolled in the program but not into. */
export interface BulkEnrollCourseFailure {
  email: string;
  courseId: string;
  reason: string;
}

/**
 * Result of a bulk enroll. Always a 200 — a partial success is the normal
 * outcome, so the caller gets the breakdown rather than an error.
 */
export interface BulkEnrollResult {
  invited: { email: string }[];
  notificationFailures: { email: string }[];
  enrolled: BulkEnrollRow[];
  alreadyEnrolled: BulkEnrollRow[];
  failed: BulkEnrollFailure[];
  courseFailures: BulkEnrollCourseFailure[];
}

// ── Stats strips (EDLYCSRWAQ-380) ─────────────────────────────────────────────

/** One month of a zero-filled series. */
export interface ProgramStatsSeriesPoint {
  period: string;
  value: number;
}

/**
 * GET /api/v1/admin/programs/stats/ — global, the table's filters do not apply.
 *
 * A null figure could not be read on the server. It is shown as "Not available", never as zero.
 */
export interface ProgramListStats {
  tiles: {
    programs: { active: number; draft: number; archived: number };
    /** Active program enrollments, the Dashboard's program funnel figure. Hidden programs are left out. */
    enrollments: number;
    learners: number;
    completionPct: number | null;
    averageCoursesPassed: number | null;
  };
  funnel: { enrolled: number; started: number | null; completed: number };
  series: { enrollmentsByMonth: ProgramStatsSeriesPoint[] };
  generatedAt: string;
}

/** GET /api/v1/admin/programs/{uuid}/stats/ */
export interface ProgramStats {
  tiles: {
    enrolled: number;
    completed: number;
    inProgress: number | null;
    notStarted: number | null;
    completionPct: number | null;
    averageCoursesPassed: number | null;
    averageDaysToComplete: number | null;
    avgProgressPercent: number | null;
  };
  series: {
    enrollmentsByMonth: ProgramStatsSeriesPoint[];
    completionsByMonth: ProgramStatsSeriesPoint[];
  };
  /** One entry per course of the program. null when grades or certificates cannot be read. */
  courses: { courseId: string; courseName: string; passed: number }[] | null;
  generatedAt: string;
}
