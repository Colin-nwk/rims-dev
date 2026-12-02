import type { ApiError } from "@/lib/api/types";

interface FieldErrorTarget {
  setFieldError: (field: string, message: string | undefined) => void;
  setFieldTouched: (field: string, touched?: boolean, shouldValidate?: boolean) => unknown;
}

/**
 * Show the server's validation messages under the matching form fields.
 * Returns true when at least one field error was shown.
 */
export function applyServerErrors(
  error: ApiError,
  form: FieldErrorTarget,
  fields: readonly string[],
): boolean {
  let applied = false;

  for (const field of fields) {
    const message = error.errors?.[field]?.[0];
    if (message) {
      form.setFieldTouched(field, true, false);
      form.setFieldError(field, message);
      applied = true;
    }
  }

  return applied;
}

/** True when the request never reached the server (offline, timeout). */
export const isNetworkError = (error: ApiError): boolean => error.status === 0;
