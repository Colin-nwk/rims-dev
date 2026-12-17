import type { ApiError } from "./types";

const isApiError = (error: unknown): error is ApiError =>
  !!error &&
  typeof error === "object" &&
  "message" in error &&
  "status" in error;

/**
 * Readable message from any thrown value: the API client's normalised error,
 * an Error, or a string. Prefers the first field error on validation failures,
 * since Laravel's top-level 422 message is generic.
 */
export function getErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (isApiError(error)) {
    const firstFieldError = error.errors
      ? Object.values(error.errors).flat()[0]
      : undefined;
    if (error.status === 422 && firstFieldError) return firstFieldError;
    return error.message || fallback;
  }
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return fallback;
}

/**
 * Put server validation errors on the form fields (and mark them touched so they
 * show). Returns the field names that were set, in server order.
 * Pass shouldValidate=false to setFieldTouched: these forms have no validate
 * function, so re-validating would wipe the errors just set.
 */
export function applyServerFieldErrors(
  error: unknown,
  helpers: {
    setFieldError: (field: string, message: string | undefined) => void;
    setFieldTouched: (
      field: string,
      isTouched?: boolean,
      shouldValidate?: boolean,
    ) => unknown;
  },
): string[] {
  const fieldErrors = getFieldErrors(error);
  Object.entries(fieldErrors).forEach(([field, message]) => {
    helpers.setFieldError(field, message);
    helpers.setFieldTouched(field, true, false);
  });
  return Object.keys(fieldErrors);
}

/** HTTP status of a thrown value (0 for network failures/timeouts). */
export function getErrorStatus(error: unknown): number | undefined {
  return isApiError(error) ? error.status : undefined;
}

/**
 * Laravel validation errors as `{ "details.nin": "The nin has already been taken." }`
 * (first message per field), or an empty object.
 */
export function getFieldErrors(error: unknown): Record<string, string> {
  if (!isApiError(error) || !error.errors) return {};
  return Object.fromEntries(
    Object.entries(error.errors)
      .filter(([, messages]) => Array.isArray(messages) && messages.length > 0)
      .map(([field, messages]) => [field, messages[0]]),
  );
}
