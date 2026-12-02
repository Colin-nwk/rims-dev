import type { FormikHelpers } from "formik";
import { toast } from "react-toastify";
import { applyServerFieldErrors, getErrorMessage } from "@/lib/api/errors";
import type {
  CreateStaffEducationFormData,
  UpdateStaffEducationFormData,
  UploadProgressHandler,
} from "@/lib/api/staff-education";
import { getChangedFields } from "@/lib/utils";

export type QualificationFormValues =
  | CreateStaffEducationFormData
  | UpdateStaffEducationFormData;

/**
 * Page-level submit for the qualification forms. It must return the mutation promise
 * (reject on failure) so the form can show server errors and stay open.
 */
export type QualificationSubmitHandler = (
  data: QualificationFormValues,
  educationId?: number,
  onUploadProgress?: UploadProgressHandler,
) => Promise<unknown>;

export const UNSAVED_CHANGES_MESSAGE =
  "You have unsaved changes. Discard them?";

/** YYYY-MM-DD for an <input type="date"> from a date or datetime string. */
export const formatDateForInput = (dateString: string | null): string => {
  if (!dateString) return "";
  return dateString.split("T")[0].split(" ")[0];
};

/**
 * Only the changed fields for an update. When just one date changed, the other stored
 * date is sent too so the server checks the pair rather than one date against the record.
 */
export const buildUpdatePayload = (
  values: QualificationFormValues,
  initialValues: QualificationFormValues,
): UpdateStaffEducationFormData => {
  const changed = getChangedFields(
    values as Record<string, unknown>,
    initialValues as Record<string, unknown>,
    ["service_no"],
  ) as UpdateStaffEducationFormData;

  const startChanged = "start_date" in changed;
  const endChanged = "end_date" in changed;
  if (startChanged && !endChanged && initialValues.end_date) {
    changed.end_date = initialValues.end_date;
  }
  if (endChanged && !startChanged && initialValues.start_date) {
    changed.start_date = initialValues.start_date;
  }
  return changed;
};

/** Put server validation errors on the form and toast a readable message. */
export const reportSubmitError = (
  error: unknown,
  helpers: Pick<
    FormikHelpers<QualificationFormValues>,
    "setFieldError" | "setFieldTouched"
  >,
  fallback: string,
) => {
  applyServerFieldErrors(error, helpers);
  toast.error(getErrorMessage(error, fallback));
};
