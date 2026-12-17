import React from "react";
import { LabelHint } from "@/components/ui/LabelHint";
import type { GenericData } from "@/lib/api/statistics/types";
import {
  POSTING_CATEGORY_LABELS,
  type PostingCategory,
  type PostingFilterValue,
} from "@/lib/helpers/postingLocation";

const CATEGORY_ORDER: PostingCategory[] = [
  "headquarters",
  "zone",
  "state",
  "custodial_center",
  "special_institute",
];

const DEFAULT_SELECT_CLASS =
  "w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 disabled:opacity-50";
const DEFAULT_LABEL_CLASS = "block mb-1 text-sm font-medium text-slate-700";

const HINTS = {
  postedTo:
    "Where the staff is currently posted: National Headquarters, a Zonal Command, a State Command, a Custodial Center or a Special Institute.",
  withinZone:
    "Shows all staff posted anywhere inside the chosen zone: the Zonal Command itself plus the State Commands and Custodial Centers that belong to that zone. Headquarters and Special Institutes are not part of any zone.",
  zonalCommand:
    "Shows only staff posted directly to the chosen Zonal Command office, not those posted to states or centers in that zone.",
  stateCommand:
    "Shows only staff posted directly to the chosen State Command office, not those posted to custodial centers in that state.",
} as const;

const toNumber = (value: string): number | undefined =>
  value === "" ? undefined : Number(value);

export interface PostingFilterFieldsProps {
  value: PostingFilterValue;
  onChange: (next: PostingFilterValue) => void;
  genericData?: GenericData;
  disabled?: boolean;
  /** Show the "Not Posted" option (staff lists only; postings are always posted). */
  allowNotPosted?: boolean;
  selectClassName?: string;
  labelClassName?: string;
}

/**
 * "Posted To" filter plus the sub-filters that apply to the chosen posting type.
 * Renders one grid cell per field so it slots into the parent's filter grid.
 */
export const PostingFilterFields: React.FC<PostingFilterFieldsProps> = ({
  value,
  onChange,
  genericData,
  disabled = false,
  allowNotPosted = true,
  selectClassName = DEFAULT_SELECT_CLASS,
  labelClassName = DEFAULT_LABEL_CLASS,
}) => {
  const category = value.posting_category ?? "";
  const states = genericData?.states ?? [];
  const prisons = React.useMemo(
    () =>
      value.posting_state_id
        ? (genericData?.prisons ?? []).filter(
            (prison) => prison.state_id === Number(value.posting_state_id),
          )
        : [],
    [genericData?.prisons, value.posting_state_id],
  );

  const field = (label: string, control: React.ReactNode, hint?: string) => (
    <div>
      <label className={labelClassName}>
        {hint ? <LabelHint hint={hint}>{label}</LabelHint> : label}
      </label>
      {control}
    </div>
  );

  const zoneSelect = (label: string, emptyLabel: string, hint: string) =>
    field(
      label,
      <select
        value={value.zone_id ?? ""}
        onChange={(e) => onChange({ ...value, zone_id: toNumber(e.target.value) })}
        disabled={disabled}
        className={selectClassName}
      >
        <option value="">{emptyLabel}</option>
        {genericData?.zones?.map((zone) => (
          <option key={zone.id} value={zone.id}>
            Zone {zone.zone}
          </option>
        ))}
      </select>,
      hint,
    );

  const stateSelect = (label: string, hint?: string) =>
    field(
      label,
      <select
        value={value.posting_state_id ?? ""}
        onChange={(e) =>
          onChange({
            ...value,
            posting_state_id: toNumber(e.target.value),
            prison: undefined,
          })
        }
        disabled={disabled}
        className={selectClassName}
      >
        <option value="">All States</option>
        {states.map((state) => (
          <option key={state.id} value={state.id}>
            {state.state}
          </option>
        ))}
      </select>,
      hint,
    );

  return (
    <>
      {field(
        "Posted To",
        <select
          value={category}
          onChange={(e) =>
            onChange({
              posting_category: (e.target.value ||
                undefined) as PostingFilterValue["posting_category"],
            })
          }
          disabled={disabled}
          className={selectClassName}
        >
          <option value="">All Postings</option>
          {CATEGORY_ORDER.map((key) => (
            <option key={key} value={key}>
              {POSTING_CATEGORY_LABELS[key]}
            </option>
          ))}
          {allowNotPosted && <option value="none">Not Posted</option>}
        </select>,
        HINTS.postedTo,
      )}

      {category === "" && zoneSelect("Within Zone", "All Zones", HINTS.withinZone)}

      {category === "zone" &&
        zoneSelect("Zonal Command", "All Zonal Commands", HINTS.zonalCommand)}

      {category === "state" && stateSelect("State Command", HINTS.stateCommand)}

      {category === "custodial_center" && (
        <>
          {stateSelect("State")}
          {field(
            "Custodial Center",
            <select
              value={value.prison ?? ""}
              onChange={(e) => onChange({ ...value, prison: toNumber(e.target.value) })}
              disabled={disabled || !value.posting_state_id}
              className={selectClassName}
            >
              <option value="">
                {value.posting_state_id ? "All Centers in State" : "Select State First"}
              </option>
              {prisons.map((prison) => (
                <option key={prison.id} value={prison.id}>
                  {prison.prison_name}
                </option>
              ))}
            </select>,
          )}
        </>
      )}

      {category === "special_institute" &&
        field(
          "Special Institute",
          <select
            value={value.training_institute_id ?? ""}
            onChange={(e) =>
              onChange({ ...value, training_institute_id: toNumber(e.target.value) })
            }
            disabled={disabled}
            className={selectClassName}
          >
            <option value="">All Special Institutes</option>
            {genericData?.training_institutes?.map((institute) => (
              <option key={institute.id} value={institute.id}>
                {institute.name}
              </option>
            ))}
          </select>,
        )}
    </>
  );
};
