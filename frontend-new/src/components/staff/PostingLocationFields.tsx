import React from "react";
import { AlertCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { GenericData } from "@/lib/api/statistics/types";
import type { PostingLocationValues } from "@/lib/helpers/postingLocation";

type RadioGroupValue = "headquarters" | "zone" | "state" | "custodial";

const RADIO_OPTIONS: { value: RadioGroupValue; label: string }[] = [
  { value: "headquarters", label: "Headquarters" },
  { value: "zone", label: "Zone" },
  { value: "state", label: "State" },
  { value: "custodial", label: "Custodial Center / Special Institute" },
];

const groupFor = (
  category: PostingLocationValues["posting_category"],
): RadioGroupValue | null => {
  if (!category) return null;
  if (category === "custodial_center" || category === "special_institute") {
    return "custodial";
  }
  return category;
};

const toNumberOrEmpty = (value: string): number | "" =>
  value === "" ? "" : Number(value);

const FieldSelect: React.FC<
  {
    label: string;
    error?: string;
    children: React.ReactNode;
  } & React.SelectHTMLAttributes<HTMLSelectElement>
> = ({ label, error, children, required, ...props }) => {
  const id = React.useId();
  return (
    <div className="w-full space-y-1.5">
      <label
        htmlFor={id}
        className={`block text-sm font-medium ${error ? "text-red-600" : "text-slate-700"}`}
      >
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>
      <select
        id={id}
        className={`flex h-10 w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:border-transparent disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-200 ${
          error
            ? "border-red-500 focus:ring-red-500 bg-red-50"
            : "border-slate-300 focus:ring-emerald-500"
        }`}
        {...props}
      >
        {children}
      </select>
      {error && (
        <p className="flex items-center gap-1 text-xs font-medium text-red-600" role="alert">
          <AlertCircle className="w-3 h-3" />
          {error}
        </p>
      )}
    </div>
  );
};

export interface PostingLocationFieldsProps {
  values: PostingLocationValues & Record<string, unknown>;
  setFieldValue: (field: string, value: unknown) => void;
  errors?: Partial<Record<string, unknown>>;
  genericData?: GenericData;
  disabled?: boolean;
  /** Form key holding the posting date (command_post_date on staff, start_date on postings). */
  dateField: string;
  dateLabel?: string;
  dateRequired?: boolean;
  /** Max radio columns; use 2 inside narrow containers such as modals. */
  columns?: 2 | 4;
}

/**
 * Radio-driven picker for where a staff member is posted:
 * Headquarters, a Zone, a State command, or a Custodial Center / Special Institute.
 */
export const PostingLocationFields: React.FC<PostingLocationFieldsProps> = ({
  values,
  setFieldValue,
  errors = {},
  genericData,
  disabled = false,
  dateField,
  dateLabel = "Posting Date",
  dateRequired = true,
  columns = 4,
}) => {
  const [group, setGroup] = React.useState<RadioGroupValue | null>(() =>
    groupFor(values.posting_category),
  );

  // Keep the radio in sync when the form is reset / loaded asynchronously.
  React.useEffect(() => {
    const fromValues = groupFor(values.posting_category);
    if (fromValues) setGroup(fromValues);
  }, [values.posting_category]);

  const errorFor = (field: string) => {
    const err = errors[field];
    return typeof err === "string" ? err : undefined;
  };

  const clearLocation = (keep: string[] = []) => {
    (["zone_id", "posting_state_id", "prison", "training_institute_id"] as const)
      .filter((field) => !keep.includes(field))
      .forEach((field) => setFieldValue(field, ""));
  };

  const handleGroupChange = (next: RadioGroupValue) => {
    if (next === group) return;
    setGroup(next);
    clearLocation();
    setFieldValue("posting_category", next === "custodial" ? "" : next);
  };

  const handleSubTypeChange = (next: string) => {
    clearLocation();
    setFieldValue("posting_category", next);
  };

  const prisonsForState = React.useMemo(() => {
    const prisons = genericData?.prisons ?? [];
    if (!values.posting_state_id) return [];
    const stateId = Number(values.posting_state_id);
    return prisons.filter((prison) => prison.state_id === stateId);
  }, [genericData?.prisons, values.posting_state_id]);

  const states = (genericData?.states ?? []).filter(
    (state) => !/headquarters/i.test(state.state),
  );

  return (
    <div className="space-y-4">
      <div
        role="radiogroup"
        aria-label="Posted to"
        className={`grid grid-cols-1 gap-2 sm:grid-cols-2 ${columns === 4 ? "lg:grid-cols-4" : ""}`}
      >
        {RADIO_OPTIONS.map((option) => {
          const checked = group === option.value;
          return (
            <label
              key={option.value}
              className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2.5 text-sm transition-colors ${
                checked
                  ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                  : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
              } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <input
                type="radio"
                name="posting_group"
                value={option.value}
                checked={checked}
                disabled={disabled}
                onChange={() => handleGroupChange(option.value)}
                className="h-4 w-4 accent-emerald-600"
              />
              {option.label}
            </label>
          );
        })}
      </div>
      {errorFor("posting_category") && !group && (
        <p className="flex items-center gap-1 text-xs font-medium text-red-600" role="alert">
          <AlertCircle className="w-3 h-3" />
          {errorFor("posting_category")}
        </p>
      )}

      {group && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {group === "zone" && (
            <FieldSelect
              label="Zonal Command"
              required
              value={values.zone_id ?? ""}
              onChange={(e) => setFieldValue("zone_id", toNumberOrEmpty(e.target.value))}
              error={errorFor("zone_id")}
              disabled={disabled}
            >
              <option value="">Select Zonal Command</option>
              {genericData?.zones?.map((zone) => (
                <option key={zone.id} value={zone.id}>
                  Zone {zone.zone}
                </option>
              ))}
            </FieldSelect>
          )}

          {group === "state" && (
            <FieldSelect
              label="State Command"
              required
              value={values.posting_state_id ?? ""}
              onChange={(e) =>
                setFieldValue("posting_state_id", toNumberOrEmpty(e.target.value))
              }
              error={errorFor("posting_state_id")}
              disabled={disabled}
            >
              <option value="">Select State Command</option>
              {states.map((state) => (
                <option key={state.id} value={state.id}>
                  {state.state}
                </option>
              ))}
            </FieldSelect>
          )}

          {group === "custodial" && (
            <FieldSelect
              label="Type"
              required
              value={
                values.posting_category === "custodial_center" ||
                values.posting_category === "special_institute"
                  ? values.posting_category
                  : ""
              }
              onChange={(e) => handleSubTypeChange(e.target.value)}
              error={errorFor("posting_category")}
              disabled={disabled}
            >
              <option value="">Select Type</option>
              <option value="custodial_center">Custodial Center</option>
              <option value="special_institute">Special Institute</option>
            </FieldSelect>
          )}

          {values.posting_category === "custodial_center" && (
            <>
              <FieldSelect
                label="State"
                required
                value={values.posting_state_id ?? ""}
                onChange={(e) => {
                  setFieldValue("posting_state_id", toNumberOrEmpty(e.target.value));
                  setFieldValue("prison", "");
                }}
                error={errorFor("posting_state_id")}
                disabled={disabled}
              >
                <option value="">Select State</option>
                {states.map((state) => (
                  <option key={state.id} value={state.id}>
                    {state.state}
                  </option>
                ))}
              </FieldSelect>
              <FieldSelect
                label="Custodial Center"
                required
                value={values.prison ?? ""}
                onChange={(e) => setFieldValue("prison", toNumberOrEmpty(e.target.value))}
                error={errorFor("prison")}
                disabled={disabled || !values.posting_state_id}
              >
                <option value="">
                  {values.posting_state_id
                    ? prisonsForState.length
                      ? "Select Custodial Center"
                      : "No custodial centers in this state"
                    : "Select State First"}
                </option>
                {prisonsForState.map((prison) => (
                  <option key={prison.id} value={prison.id}>
                    {prison.prison_name}
                  </option>
                ))}
              </FieldSelect>
            </>
          )}

          {values.posting_category === "special_institute" && (
            <FieldSelect
              label="Special Institute"
              required
              value={values.training_institute_id ?? ""}
              onChange={(e) =>
                setFieldValue("training_institute_id", toNumberOrEmpty(e.target.value))
              }
              error={errorFor("training_institute_id")}
              disabled={disabled}
            >
              <option value="">Select Special Institute</option>
              {genericData?.training_institutes?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </FieldSelect>
          )}

          <Input
            label={dateLabel}
            name={dateField}
            type="date"
            required={dateRequired}
            value={(values[dateField] as string) || ""}
            onChange={(e) => setFieldValue(dateField, e.target.value)}
            error={errorFor(dateField)}
            disabled={disabled}
          />
        </div>
      )}
    </div>
  );
};
