import type { GenericData } from "@/lib/api/statistics/types";
import type { StaffReportCriteria, StaffReportOptions } from "@/lib/api/staff-reports/types";

export type PostingCategory =
  | "headquarters"
  | "zone"
  | "state"
  | "custodial_center"
  | "special_institute";

/** Form keys shared by the staff form and the staff posting form. */
export const POSTING_LOCATION_FIELDS = [
  "posting_category",
  "zone_id",
  "posting_state_id",
  "prison",
  "training_institute_id",
] as const;

export type PostingLocationValues = {
  posting_category?: PostingCategory | "" | null;
  zone_id?: number | string | null;
  posting_state_id?: number | string | null;
  prison?: number | string | null;
  training_institute_id?: number | string | null;
};

export const POSTING_CATEGORY_LABELS: Record<PostingCategory, string> = {
  headquarters: "National Headquarters",
  zone: "Zonal Command",
  state: "State Command",
  custodial_center: "Custodial Center",
  special_institute: "Special Institute",
};

/** Filter value used by the "Posted To" filters ("none" = not posted). */
export type PostingFilterValue = {
  posting_category?: PostingCategory | "none";
  zone_id?: number;
  posting_state_id?: number;
  prison?: number;
  training_institute_id?: number;
};

export const POSTING_FILTER_KEYS = [
  "posting_category",
  "zone_id",
  "posting_state_id",
  "prison",
  "training_institute_id",
] as const;

/**
 * Human summary of a posting filter, e.g. "Custodial Center · Kuje (F.C.T.)".
 */
export const describePostingFilter = (
  value: PostingFilterValue,
  genericData?: GenericData,
): string | null => {
  const parts: string[] = [];
  const category = value.posting_category;
  if (category === "none") parts.push("Not Posted");
  else if (category) parts.push(POSTING_CATEGORY_LABELS[category]);

  const zone = genericData?.zones?.find((z) => z.id === Number(value.zone_id));
  if (value.zone_id && zone) parts.push(`${category ? "" : "Within "}Zone ${zone.zone}`.trim());
  const state = genericData?.states?.find((s) => s.id === Number(value.posting_state_id));
  if (value.posting_state_id && state) parts.push(state.state);
  const prison = genericData?.prisons?.find((p) => p.id === Number(value.prison));
  if (value.prison && prison) parts.push(prison.prison_name);
  const institute = genericData?.training_institutes?.find(
    (t) => t.id === Number(value.training_institute_id),
  );
  if (value.training_institute_id && institute) parts.push(institute.name);

  return parts.length ? parts.join(" · ") : null;
};

/**
 * Human label for a staff/posting's current location, e.g. "Kuje (F.C.T.)".
 */
export const describePostingLocation = (
  values: PostingLocationValues,
  genericData?: GenericData,
): string | null => {
  const category = values.posting_category;
  if (!category) return null;
  const stateName = genericData?.states?.find(
    (s) => s.id === Number(values.posting_state_id),
  )?.state;
  switch (category) {
    case "headquarters":
      return "National Headquarters";
    case "zone": {
      const zone = genericData?.zones?.find((z) => z.id === Number(values.zone_id));
      return zone ? `Zone ${zone.zone}` : null;
    }
    case "state":
      return stateName ? `${stateName} Command` : null;
    case "custodial_center": {
      const prison = genericData?.prisons?.find((p) => p.id === Number(values.prison));
      return prison ? `${prison.prison_name}${stateName ? `, ${stateName}` : ""}` : null;
    }
    case "special_institute":
      return (
        genericData?.training_institutes?.find(
          (t) => t.id === Number(values.training_institute_id),
        )?.name ?? null
      );
    default:
      return null;
  }
};

/**
 * Validate a posting block. Returns field → message.
 */
export const validatePostingLocation = (
  values: PostingLocationValues & Record<string, unknown>,
  dateField: string,
  options: { requireCategory?: boolean } = {},
): Record<string, string> => {
  const errs: Record<string, string> = {};
  const category = values.posting_category;
  if (!category) {
    if (options.requireCategory) errs.posting_category = "Select where the staff member is posted";
    return errs;
  }
  if (category === "zone" && !values.zone_id) errs.zone_id = "Select a zonal command";
  if (category === "state" && !values.posting_state_id) errs.posting_state_id = "Select a state command";
  if (category === "custodial_center") {
    if (!values.posting_state_id) errs.posting_state_id = "Select a state";
    if (!values.prison) errs.prison = "Select a custodial center";
  }
  if (category === "special_institute" && !values.training_institute_id) {
    errs.training_institute_id = "Select a special institute";
  }
  if (!values[dateField]) errs[dateField] = "Posting date is required";
  return errs;
};

/**
 * Staff Reports use their own (scoped) option lists; adapt them to the lookup shape
 * used by the posting filter fields.
 */
export const postingLookupsFromReportOptions = (
  options: StaffReportOptions,
): GenericData =>
  ({
    zones: options.zones.map((z) => ({ id: Number(z.id), zone: z.name, status: true })),
    states: options.states.map((s) => ({
      id: Number(s.id),
      state: s.name,
      zone_id: s.zone_id ?? 0,
      status: true,
    })),
    prisons: options.prisons.map((p) => ({
      id: Number(p.id),
      prison_name: p.name,
      state_id: p.state_id ?? 0,
      status: true,
    })),
    training_institutes: options.training_institutes.map((t) => ({
      id: Number(t.id),
      name: t.name,
      status: true,
    })),
  }) as unknown as GenericData;

/** Report criteria (array based) -> single-value posting filter. */
export const postingFilterFromCriteria = (
  criteria: StaffReportCriteria,
): PostingFilterValue => ({
  posting_category: criteria.posting_categories?.[0] as PostingFilterValue["posting_category"],
  zone_id: criteria.zone_ids?.[0],
  posting_state_id: criteria.state_ids?.[0],
  prison: criteria.prison_ids?.[0],
  training_institute_id: criteria.training_institute_ids?.[0],
});

/** Single-value posting filter -> report criteria arrays (replaces all posting keys). */
export const criteriaWithPostingFilter = (
  criteria: StaffReportCriteria,
  value: PostingFilterValue,
): StaffReportCriteria => {
  const wrap = <T,>(v: T | undefined) => (v === undefined ? undefined : [v]);
  return {
    ...criteria,
    posting_categories: wrap(value.posting_category),
    zone_ids: wrap(value.zone_id),
    state_ids: wrap(value.posting_state_id),
    prison_ids: wrap(value.prison),
    training_institute_ids: wrap(value.training_institute_id),
  };
};
