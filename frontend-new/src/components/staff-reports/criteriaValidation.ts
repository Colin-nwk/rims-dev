import { getFieldErrors } from "@/lib/api/errors";
import type { StaffReportCriteria } from "@/lib/api/staff-reports";

/** Field errors keyed by criteria path, e.g. "age.max" or "appointment_date.to". */
export type CriteriaErrors = Record<string, string>;

export const DATE_RANGE_KEYS = [
  "appointment_date",
  "date_of_birth",
  "last_login",
  "record_created",
] as const;

export const MIN_AGE = 15;
export const MAX_AGE = 100;

/** Same rules as StaffReportRequest, so invalid filters never reach the server. */
export function validateCriteria(criteria: StaffReportCriteria): CriteriaErrors {
  const errors: CriteriaErrors = {};

  (["min", "max"] as const).forEach((bound) => {
    const value = criteria.age?.[bound];
    if (
      value !== undefined &&
      (!Number.isInteger(value) || value < MIN_AGE || value > MAX_AGE)
    ) {
      errors[`age.${bound}`] = `Enter a whole number from ${MIN_AGE} to ${MAX_AGE}.`;
    }
  });
  const { min, max } = criteria.age ?? {};
  if (
    min !== undefined &&
    max !== undefined &&
    !errors["age.min"] &&
    !errors["age.max"] &&
    max < min
  ) {
    errors["age.max"] = "Maximum age must be at least the minimum age.";
  }

  DATE_RANGE_KEYS.forEach((key) => {
    const range = criteria[key];
    if (range?.from && range.to && range.to < range.from) {
      errors[`${key}.to`] = "End date must be on or after the start date.";
    }
  });

  if (criteria.search && criteria.search.length > 100) {
    errors.search = "Search must be 100 characters or fewer.";
  }

  return errors;
}

/** Server validation errors for the criteria, keyed the same way as validateCriteria. */
export function serverCriteriaErrors(error: unknown): CriteriaErrors {
  return Object.fromEntries(
    Object.entries(getFieldErrors(error))
      .filter(([field]) => field.startsWith("criteria."))
      .map(([field, message]) => [field.slice("criteria.".length), message]),
  );
}
