import type {
  PostingCategory,
} from "@/lib/helpers/postingLocation";

/** Slim staff summary embedded in each posting row. */
export interface StaffPostingStaff {
  id?: number;
  service_no: string;
  surname: string;
  first_name: string;
  other_names?: string | null;
  photo?: string | null;
  present_rank?: number | string | null;
  present_rank_name?: string | null;
  updated_at?: string | null;
}

export type StaffPostingStatus = "active" | "completed" | "terminated";

export interface StaffPosting {
  id: number;
  service_no: string;
  /** Legacy free-text posting type (pre posting-category records) */
  type?: string | null;
  posting_category?: PostingCategory | null;
  zone_id?: number | null;
  state_id?: number | null;
  prison_id?: number | null;
  training_institute_id?: number | null;
  station_name?: string | null;
  station_location?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  status: StaffPostingStatus;
  reason?: string | null;
  remarks?: string | null;
  created_by_type?: string | null;
  created_by_id?: number | null;
  created_at: string;
  updated_at: string;
  staff?: StaffPostingStaff | null;
}

export interface StaffPostingFilters {
  service_no?: string;
  type?: string;
  posting_category?: PostingCategory | string;
  zone_id?: number;
  posting_state_id?: number;
  prison?: number;
  training_institute_id?: number;
  status?: StaffPostingStatus | string;
  station_name?: string;
  search?: string;
  sort?: StaffPostingSortField;
  sort_dir?: "asc" | "desc";
}

/** Columns the API can sort postings by (anything else falls back to newest first). */
export type StaffPostingSortField =
  | "start_date"
  | "end_date"
  | "created_at"
  | "service_no"
  | "posting_category"
  | "status";

/** Location fields shared with the staff form (see PostingLocationFields). */
export interface StaffPostingLocationDTO {
  posting_category?: PostingCategory;
  zone_id?: number;
  posting_state_id?: number;
  prison?: number;
  training_institute_id?: number;
}

export interface CreateStaffPostingDTO extends StaffPostingLocationDTO {
  service_no: string;
  start_date: string;
  end_date?: string;
  status: StaffPostingStatus;
  reason?: string;
  remarks?: string;
}

export interface UpdateStaffPostingDTO extends StaffPostingLocationDTO {
  start_date?: string;
  end_date?: string;
  status?: StaffPostingStatus;
  reason?: string;
  remarks?: string;
}

export interface CompleteStaffPostingDTO {
  end_date?: string;
  remarks?: string;
}

export interface StaffPostingStatusOption {
  value: StaffPostingStatus;
  label: string;
}

export interface StaffPostingTypeOption {
  value: string;
  label: string;
}

export const STAFF_POSTING_STATUS_LABELS: Record<StaffPostingStatus, string> = {
  active: "Active",
  completed: "Completed",
  terminated: "Terminated",
};

export const STAFF_POSTING_STATUS_STYLES: Record<StaffPostingStatus, string> = {
  active: "bg-emerald-100 text-emerald-700",
  completed: "bg-slate-100 text-slate-700",
  terminated: "bg-red-100 text-red-700",
};

export const STAFF_POSTING_STATUS_OPTIONS: StaffPostingStatusOption[] = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "terminated", label: "Terminated" },
];

export const STAFF_POSTING_CATEGORY_OPTIONS: StaffPostingTypeOption[] = [
  { value: "headquarters", label: "National Headquarters" },
  { value: "zone", label: "Zonal Command" },
  { value: "state", label: "State Command" },
  { value: "custodial_center", label: "Custodial Center" },
  { value: "special_institute", label: "Special Institute" },
];

/** Labels for both the current categories and legacy free-text types. */
export const STAFF_POSTING_TYPE_LABELS: Record<string, string> = {
  headquarters: "National Headquarters",
  zone: "Zonal Command",
  state: "State Command",
  custodial_center: "Custodial Center",
  special_institute: "Special Institute",
  farm_center: "Farm Center",
  training_school: "Training School",
  special_assignment: "Special Assignment",
  other: "Other",
};
