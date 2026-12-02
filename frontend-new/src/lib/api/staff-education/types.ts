import { z } from "zod";

/**
 * Staff Education Types & Schemas
 */

// Staff Education entity
export interface StaffEducation {
  id: number;
  service_no: string;
  institution: string;
  course: string | null;
  type: string;
  start_date: string;
  end_date: string | null;
  url: string | null;
  created_at: string;
  updated_at: string;
  /**
   * Slim staff summary. Only admin lists include it; staff users' own rows have none.
   */
  staff?: StaffEducationStaffSummary;
}

export interface StaffEducationStaffSummary {
  id?: number;
  service_no: string;
  surname: string;
  first_name: string;
  other_names: string | null;
  photo: string | null;
  present_rank: number | string | null;
  present_rank_name: string | null;
  updated_at?: string | null;
  initial_rank?: number | string | null;
  initial_rank_name?: string | null;
}

/** Columns the API can sort by (`sort_by`). */
export const STAFF_EDUCATION_SORTABLE = [
  "start_date",
  "end_date",
  "institution",
  "course",
  "type",
  "created_at",
] as const;
export type StaffEducationSortField = (typeof STAFF_EDUCATION_SORTABLE)[number];

/** Server caps `per_page` at this value. */
export const STAFF_EDUCATION_MAX_PER_PAGE = 500;

/** Upload progress callback, in percent (0-100). */
export type UploadProgressHandler = (percent: number) => void;

// Stats from the API
export interface StaffEducationStats {
  with_certificate: number;
  without_certificate: number;
}

// Filter options
export interface StaffEducationFilters {
  service_no?: string;
  institution?: string;
  course?: string;
  type?: string;
  start_date_from?: string;
  start_date_to?: string;
  end_date_from?: string;
  end_date_to?: string;
  /** Location filters apply to the staff member's current posting (same keys as the staff directory). */
  posting_category?: string;
  zone_id?: number;
  posting_state_id?: number;
  prison?: number;
  training_institute_id?: number;
  search?: string;
  sort_by?: string;
  sort_direction?: "asc" | "desc";
}

// Create DTO
export interface CreateStaffEducationDTO {
  service_no: string;
  institution: string;
  course?: string;
  type: string;
  start_date: string;
  end_date?: string;
  url?: File;
}

// Update DTO
export interface UpdateStaffEducationDTO {
  service_no?: string;
  institution?: string;
  course?: string;
  type?: string;
  start_date?: string;
  end_date?: string;
  url?: File;
}

// Form data types
export type CreateStaffEducationFormData = Omit<
  CreateStaffEducationDTO,
  "url"
> & {
  url?: File;
};

export type UpdateStaffEducationFormData = Omit<
  UpdateStaffEducationDTO,
  "url"
> & {
  url?: File;
};

// Helper for required string fields
const requiredString = (fieldName: string) =>
  z
    .string({
      error: `${fieldName} is required`,
    })
    .min(1, `${fieldName} is required`);

// Helper for optional string fields (allows empty strings)
const optionalString = () =>
  z.union([z.string(), z.literal(""), z.undefined()]).optional();

/** Certificate upload rules (mirrors the server's mimes/max). */
export const CERTIFICATE_MAX_BYTES = 5 * 1024 * 1024;
export const CERTIFICATE_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
];
export const CERTIFICATE_IMAGE_TYPES = ["image/jpeg", "image/jpg", "image/png"];

/** Why a picked certificate file is rejected, or null when it is acceptable. */
export const certificateFileError = (file: File): string | null => {
  if (!CERTIFICATE_MIME_TYPES.includes(file.type)) {
    return "File must be PDF, JPG, JPEG, or PNG format";
  }
  if (file.size > CERTIFICATE_MAX_BYTES) {
    return "File size must be less than 5MB";
  }
  return null;
};

// File validation helper
const fileValidation = z
  .instanceof(File, { message: "Please upload a valid file" })
  .refine(
    (file) => file.size <= CERTIFICATE_MAX_BYTES,
    "File size must be less than 5MB",
  )
  .refine(
    (file) => CERTIFICATE_MIME_TYPES.includes(file.type),
    "File must be PDF, JPG, JPEG, or PNG format",
  )
  .optional();

/** Today as a local YYYY-MM-DD string (toISOString would give the UTC date). */
export const todayLocalDate = (): string => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
};

const MAX_TEXT = 255;

// Date checks shared by create and update. They run once the fields themselves are valid,
// and put each issue on the field it belongs to.
const refineDates = (
  values: { start_date?: string; end_date?: string },
  ctx: z.RefinementCtx,
) => {
  const start = values.start_date || "";
  const end = values.end_date || "";
  if (start && start > todayLocalDate()) {
    ctx.addIssue({
      code: "custom",
      path: ["start_date"],
      message: "Start date cannot be in the future",
    });
  }
  if (start && end && end < start) {
    ctx.addIssue({
      code: "custom",
      path: ["end_date"],
      message: "End date must be on or after the start date",
    });
  }
};

// Zod validation schemas
export const createStaffEducationSchema = z
  .object({
    service_no: requiredString("Service number"),
    institution: requiredString("Institution name").max(
      MAX_TEXT,
      `Institution name must be at most ${MAX_TEXT} characters`,
    ),
    course: optionalString().refine(
      (value) => !value || value.length <= MAX_TEXT,
      `Course must be at most ${MAX_TEXT} characters`,
    ),
    type: requiredString("Education type"),
    start_date: requiredString("Start date"),
    end_date: optionalString(),
    url: fileValidation,
  })
  .superRefine(refineDates);

export const updateStaffEducationSchema = z
  .object({
    service_no: optionalString(),
    institution: requiredString("Institution name").max(
      MAX_TEXT,
      `Institution name must be at most ${MAX_TEXT} characters`,
    ),
    course: optionalString().refine(
      (value) => !value || value.length <= MAX_TEXT,
      `Course must be at most ${MAX_TEXT} characters`,
    ),
    type: requiredString("Education type"),
    start_date: requiredString("Start date"),
    end_date: optionalString(),
    url: fileValidation,
  })
  .superRefine(refineDates);

// Helper functions
export const getEducationTypeColor = (): string => {
  return "bg-violet-100 text-violet-700";
};

export const formatDateRange = (
  startDate: string,
  endDate: string | null,
): string => {
  const start = new Date(startDate).getFullYear();
  const end = endDate ? new Date(endDate).getFullYear() : "Present";
  return `${start} - ${end}`;
};
