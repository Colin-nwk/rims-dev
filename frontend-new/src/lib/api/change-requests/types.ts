import type { PaginatedResponse } from "../types";

/**
 * Change Request API Types
 * Matching backend ChangeRequest model structure
 */

// Request type enum values
export const REQUEST_TYPES = ["CREATE", "UPDATE", "SENSITIVE", "DELETE"] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

// Request status enum values
export const REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

// Requester info (polymorphic - can be User or Staff)
export interface Requester {
  id: number;
  name?: string;
  email?: string;
  service_no?: string;
  surname?: string;
  first_name?: string;
}

// Approver info
export interface Approver {
  id: number;
  name: string;
  email?: string;
}

// Main ChangeRequest Model
export interface ChangeRequest {
  id: number;
  model_type: string; // e.g., "App\\Models\\Staff"
  model_id: number | null; // Null for CREATE requests
  service_no: string | null; // Reference identifier
  type: RequestType; // CREATE, UPDATE, SENSITIVE or DELETE
  data: Record<string, unknown>; // JSON data with proposed changes
  status: RequestStatus; // PENDING, APPROVED, REJECTED
  requested_by_id: number | null;
  requested_by_type: string | null; // e.g., "App\\Models\\User" or "App\\Models\\Staff"
  requested_by?: Requester | null; // Eager loaded relationship
  approved_by: number | null;
  approver?: Approver | null; // Eager loaded relationship
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
  model?: Record<string, unknown> | null; // Current data from the model (for UPDATE/SENSITIVE)
  /** Flattened dot-notation keys mapping to human-readable FK labels for `data` (UI only). */
  data_ui?: Record<string, string>;
  /** Flattened dot-notation keys mapping to human-readable FK labels for loaded `model`. */
  model_ui?: Record<string, string>;
}

// Filters for querying change requests
export interface ChangeRequestFilters {
  /** One status, or several comma-separated (e.g. "APPROVED,REJECTED"). */
  status?: RequestStatus | string;
  type?: RequestType | string;
  model_type?: string;
  service_no?: string;
  /** Free-text search (name, service no, email). */
  search?: string;
}

/** Columns the server can sort the list by. */
export const CHANGE_REQUEST_SORTABLE = [
  "created_at",
  "updated_at",
  "status",
  "type",
  "service_no",
] as const;
export type ChangeRequestSortColumn = (typeof CHANGE_REQUEST_SORTABLE)[number];

/** Extra list options understood by GET /change-requests. */
export interface ChangeRequestListFlags {
  /** Slim rows (no current model or display maps); fetch details with the detail hook. */
  summary?: boolean;
  /** Include status_counts for the same search/filters, ignoring status. */
  with_counts?: boolean;
  sort?: ChangeRequestSortColumn;
  sort_dir?: "asc" | "desc";
}

export interface ChangeRequestStatusCounts {
  PENDING: number;
  APPROVED: number;
  REJECTED: number;
  all: number;
}

/** List response: a page of requests, plus status counts when requested. */
export type ChangeRequestListResponse = PaginatedResponse<ChangeRequest> & {
  status_counts?: ChangeRequestStatusCounts;
};

/** Per-request outcome of a bulk approve/reject. */
export interface BulkActionResult {
  succeeded: number[];
  failed: Array<{ id: number; message: string }>;
  total: number;
}

// DTO for rejecting a request
export interface RejectRequestDTO {
  reason: string;
}

// Response type for approve/reject actions
export interface ChangeRequestActionResponse {
  id: number;
  status: RequestStatus;
  message?: string;
}

// Helper to get friendly model name from model_type
export function getModelName(modelType: string): string {
  const parts = modelType.split("\\");
  return parts[parts.length - 1] || modelType;
}

// Helper to get status color class
export function getStatusColor(status: RequestStatus): string {
  switch (status) {
    case "PENDING":
      return "bg-amber-100 text-amber-800";
    case "APPROVED":
      return "bg-emerald-100 text-emerald-800";
    case "REJECTED":
      return "bg-red-100 text-red-800";
    default:
      return "bg-slate-100 text-slate-800";
  }
}

// Helper to get type color class
export function getTypeColor(type: RequestType): string {
  switch (type) {
    case "CREATE":
      return "bg-blue-100 text-blue-800";
    case "UPDATE":
      return "bg-purple-100 text-purple-800";
    case "SENSITIVE":
      return "bg-orange-100 text-orange-800";
    case "DELETE":
      return "bg-red-100 text-red-800";
    default:
      return "bg-slate-100 text-slate-800";
  }
}

/**
 * Helper to get a display identifier for a change request.
 * Returns service_no for Staff, email for User, or fallback values.
 */
export function getIdentifier(request: ChangeRequest): string {
  // First try service_no (for Staff records)
  if (request.service_no) {
    return request.service_no;
  }

  // For User model, try to get email from the data payload
  const modelName = getModelName(request.model_type);
  if (modelName === "User" && request.data) {
    const email = request.data.email as string | undefined;
    if (email) {
      return email;
    }
  }

  // Fallback to requester's email if available
  if (request.requested_by?.email) {
    return request.requested_by.email;
  }

  // Fallback to requester's service_no if they are Staff
  if (request.requested_by?.service_no) {
    return request.requested_by.service_no;
  }

  return "-";
}

/** Human names for change-request field keys (matched on the last dot segment). */
const FIELD_LABELS: Record<string, string> = {
  posting_category: "Posted To",
  prison: "Custodial Center",
  prison_id: "Custodial Center",
  posting_state_id: "State",
  state_id: "State",
  zone_id: "Zone",
  training_institute_id: "Special Institute",
  staff_status_id: "Staff Status",
  work_distribution_id: "Work Distribution",
  directorate_id: "Directorate",
  command_post_date: "Posting Date",
  service_no: "Service Number",
  file_no: "File Number",
  sex: "Gender",
  level: "Grade Level",
  dob: "Date of Birth",
  lga: "LGA",
  ippis: "IPPIS",
  nin: "NIN",
  bvn: "BVN",
  pfa_name: "PFA Name",
  pension_pin: "Pension PIN",
  is_verified: "Verified",
  is_deformed: "Has Deformity",
  is_convicted: "Has Conviction",
  document_type: "Document Type",
  verification_status: "Verification Status",
  expires_at: "Expiry Date",
  mime_type: "File Type",
  file_size: "File Size",
  file_path: "File",
  verifier_id: "Verified By",
  created_by_id: "Created By",
  station_name: "Station",
};

/** Overrides where the same key means something specific on one record type. */
const MODEL_FIELD_LABELS: Record<string, Record<string, string>> = {
  StaffEducation: { type: "Education Type", url: "Certificate" },
};

/**
 * Human label for a change-request field key, e.g. "prison" -> "Custodial Center",
 * "details.next_of_kin_name" -> "Next Of Kin Name".
 */
export function formatChangeRequestFieldLabel(
  key: string,
  modelType?: string,
): string {
  const field = key.includes(".") ? key.split(".").pop() || key : key;
  const modelName = modelType ? getModelName(modelType) : "";
  const label = MODEL_FIELD_LABELS[modelName]?.[field] ?? FIELD_LABELS[field];
  if (label) return label;

  return field
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

/**
 * Prefer server-resolved FK labels (change request `data_ui` / `model_ui`) when present.
 */
export function formatChangeRequestFieldForDisplay(
  dotKey: string,
  _raw: unknown,
  uiMap: Record<string, string> | undefined,
): string | undefined {
  const resolved = uiMap?.[dotKey];
  if (typeof resolved === "string" && resolved.length > 0) {
    return resolved;
  }
  return undefined;
}
