import type { GenericData } from "@/lib/api/statistics/types";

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
