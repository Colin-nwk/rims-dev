import type { FormEvent, ReactNode } from "react";
import { useMemo } from "react";
import { ChevronDown, Filter, X } from "lucide-react";
import { FilterActions } from "@/components/ui/FilterActions";
import { SearchField } from "@/components/ui/SearchField";
import { PostingFilterFields } from "@/components/staff/PostingFilterFields";
import type {
  ReportOption,
  StaffReportCriteria,
  StaffReportOptions,
} from "@/lib/api/staff-reports";
import {
  criteriaWithPostingFilter,
  postingFilterFromCriteria,
  postingLookupsFromReportOptions,
} from "@/lib/helpers/postingLocation";
import { cn } from "@/lib/utils";
import { MAX_AGE, MIN_AGE, type CriteriaErrors } from "./criteriaValidation";

type Props = {
  draft: StaffReportCriteria;
  options: StaffReportOptions;
  /** Client and server validation errors, keyed like "age.max". */
  errors: CriteriaErrors;
  hasPendingChanges: boolean;
  showReset: boolean;
  onChange: (criteria: StaffReportCriteria) => void;
  onSubmit: (event?: FormEvent) => void;
  onReset: () => void;
  onClose: () => void;
};

type Range = { from?: string; to?: string };

const controlClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm transition-colors focus:border-ncos-green-500 focus:outline-none focus:ring-2 focus:ring-ncos-green-500 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400";
const invalidClass = "border-red-400 focus:border-red-500 focus:ring-red-200";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";
const today = () => new Date().toISOString().slice(0, 10);
const selectValue = (value?: Array<number | string>) =>
  value?.[0] === undefined ? "" : String(value[0]);

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-xs text-red-600" role="alert">
      {message}
    </p>
  );
}

function ReportSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: ReportOption[];
  onChange: (value: string) => void;
}) {
  const hasOptions = options.length > 0;
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={controlClass}
        disabled={!hasOptions}
      >
        <option value="">{hasOptions ? "All" : "No values available"}</option>
        {options.map((option) => (
          <option key={String(option.id)} value={String(option.id)}>
            {option.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function BooleanSelect({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value?: boolean;
  onChange: (value?: boolean) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <select
        id={id}
        value={value === undefined ? "" : String(value)}
        onChange={(event) =>
          onChange(
            event.target.value === "" ? undefined : event.target.value === "true",
          )
        }
        className={controlClass}
      >
        <option value="">Any</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    </div>
  );
}

function DateRange({
  name,
  label,
  value,
  error,
  allowFuture = false,
  onChange,
}: {
  name: string;
  label: string;
  value?: Range;
  error?: string;
  allowFuture?: boolean;
  onChange: (value?: Range) => void;
}) {
  const update = (key: "from" | "to", next: string) => {
    const range = { ...value, [key]: next || undefined };
    onChange(range.from || range.to ? range : undefined);
  };
  const latest = allowFuture ? undefined : today();
  const errorId = `${name}-error`;

  return (
    <fieldset>
      <legend className={labelClass}>{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-xs text-slate-500">
          <span>From</span>
          <input
            type="date"
            value={value?.from ?? ""}
            max={value?.to || latest}
            onChange={(event) => update("from", event.target.value)}
            className={controlClass}
          />
        </label>
        <label className="space-y-1 text-xs text-slate-500">
          <span>To</span>
          <input
            type="date"
            value={value?.to ?? ""}
            min={value?.from}
            max={latest}
            onChange={(event) => update("to", event.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            className={cn(controlClass, error && invalidClass)}
          />
        </label>
      </div>
      <FieldError id={errorId} message={error} />
    </fieldset>
  );
}

function AgeRange({
  value,
  errors,
  onChange,
}: {
  value?: { min?: number; max?: number };
  errors: CriteriaErrors;
  onChange: (value?: { min?: number; max?: number }) => void;
}) {
  const update = (key: "min" | "max", next: string) => {
    const range = { ...value, [key]: next === "" ? undefined : Number(next) };
    onChange(
      range.min !== undefined || range.max !== undefined ? range : undefined,
    );
  };
  const message = errors["age.min"] ?? errors["age.max"];

  return (
    <fieldset>
      <legend className={labelClass}>Age</legend>
      <div className="grid grid-cols-2 gap-2">
        {(["min", "max"] as const).map((bound) => (
          <label key={bound} className="space-y-1 text-xs text-slate-500">
            <span>{bound === "min" ? "Minimum" : "Maximum"}</span>
            <input
              type="number"
              inputMode="numeric"
              step={1}
              min={MIN_AGE}
              max={MAX_AGE}
              value={value?.[bound] ?? ""}
              onChange={(event) => update(bound, event.target.value)}
              placeholder={bound === "min" ? "e.g. 25" : "e.g. 45"}
              aria-invalid={Boolean(errors[`age.${bound}`])}
              aria-describedby={message ? "age-error" : undefined}
              className={cn(controlClass, errors[`age.${bound}`] && invalidClass)}
            />
          </label>
        ))}
      </div>
      <FieldError id="age-error" message={message} />
    </fieldset>
  );
}

function hasFilterValue(value: unknown) {
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === "object") {
    return Object.values(value).some((item) => item !== undefined && item !== "");
  }
  return value !== undefined && value !== "";
}

function countFilters(
  criteria: StaffReportCriteria,
  keys?: Array<keyof StaffReportCriteria>,
) {
  return (keys ?? (Object.keys(criteria) as Array<keyof StaffReportCriteria>)).filter(
    (key) => hasFilterValue(criteria[key]),
  ).length;
}

function FilterGroup({
  title,
  count,
  children,
  open = false,
}: {
  title: string;
  count: number;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details open={open} className="group border-b border-slate-100 pb-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-1 py-2 text-xs font-semibold uppercase tracking-wider text-slate-600 marker:hidden hover:text-slate-900">
        <span className="flex-1">{title}</span>
        {count > 0 ? (
          <span className="rounded-full bg-ncos-green-100 px-2 py-0.5 text-[11px] text-ncos-green-800">
            {count}
          </span>
        ) : null}
        <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 px-1 pt-2">{children}</div>
    </details>
  );
}

const QUICK_FILTER_BASE =
  "whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ncos-green-500";
const quickFilterClass = (active: boolean) =>
  cn(
    QUICK_FILTER_BASE,
    active
      ? "border-ncos-green-600 bg-ncos-green-700 text-white"
      : "border-slate-200 bg-white text-slate-700 hover:border-ncos-green-300",
  );

export function StaffReportFilters({
  draft,
  options,
  errors,
  hasPendingChanges,
  showReset,
  onChange,
  onSubmit,
  onReset,
  onClose,
}: Props) {
  const setNumeric = (key: keyof StaffReportCriteria, value: string) =>
    onChange({ ...draft, [key]: value ? [Number(value)] : undefined });
  const setString = (key: keyof StaffReportCriteria, value: string) =>
    onChange({ ...draft, [key]: value ? [value] : undefined });
  const setBoolean = (key: keyof StaffReportCriteria, value?: boolean) =>
    onChange({ ...draft, [key]: value });
  const postingLookups = useMemo(
    () => postingLookupsFromReportOptions(options),
    [options],
  );

  const counts = useMemo(
    () => ({
      active: countFilters(draft),
      employment: countFilters(draft, [
        "statuses",
        "staff_status_ids",
        "rank_ids",
        "levels",
        "sex",
        "age",
        "appointment_date",
        "date_of_birth",
      ]),
      personal: countFilters(draft, ["blood_groups", "genotypes", "marital_statuses"]),
      organization: countFilters(draft, [
        "directorate_ids",
        "departments",
        "work_distribution_ids",
      ]),
      posting: countFilters(draft, [
        "posting_categories",
        "zone_ids",
        "state_ids",
        "prison_ids",
        "training_institute_ids",
      ]),
      quality: countFilters(draft, [
        "missing_fields",
        "verified",
        "has_email",
        "has_photo",
        "has_education",
        "last_login",
        "record_created",
      ]),
    }),
    [draft],
  );
  const hasErrors = Object.keys(errors).length > 0;

  return (
    <aside className="h-fit rounded-lg border border-slate-200 bg-white shadow-sm lg:sticky lg:top-5">
      <form onSubmit={onSubmit} noValidate>
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Filter className="h-4 w-4 shrink-0 text-ncos-green-700" />
            <h2 className="truncate font-semibold text-slate-900">Report filters</h2>
            {counts.active > 0 ? (
              <span className="rounded-full bg-ncos-green-100 px-2 py-0.5 text-xs font-semibold text-ncos-green-800">
                {counts.active}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ncos-green-500"
            aria-label="Hide report filters"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 px-4 py-3 lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto">
          <div>
            <SearchField
              id="report-search"
              value={draft.search ?? ""}
              onChange={(value) => onChange({ ...draft, search: value || undefined })}
              placeholder="Name, service no., email..."
              inputClassName={errors.search ? invalidClass : undefined}
            />
            <FieldError id="report-search-error" message={errors.search} />
          </div>

          <div className="space-y-2 rounded-lg bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-600">Quick filters</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={draft.statuses?.[0] === 1}
                className={quickFilterClass(draft.statuses?.[0] === 1)}
                onClick={() =>
                  onChange({
                    ...draft,
                    statuses: draft.statuses?.[0] === 1 ? undefined : [1],
                  })
                }
              >
                Active staff
              </button>
              <button
                type="button"
                aria-pressed={draft.never_logged_in === true}
                className={quickFilterClass(draft.never_logged_in === true)}
                onClick={() =>
                  setBoolean("never_logged_in", draft.never_logged_in ? undefined : true)
                }
              >
                Never logged in
              </button>
              <button
                type="button"
                aria-pressed={draft.missing_fields?.[0] === "education"}
                className={quickFilterClass(draft.missing_fields?.[0] === "education")}
                onClick={() =>
                  onChange({
                    ...draft,
                    missing_fields:
                      draft.missing_fields?.[0] === "education"
                        ? undefined
                        : ["education"],
                  })
                }
              >
                Missing education
              </button>
            </div>
          </div>

          <FilterGroup title="Employment" count={counts.employment} open>
            <ReportSelect id="report-account-status" label="Account status" value={selectValue(draft.statuses)} options={options.statuses} onChange={(value) => setNumeric("statuses", value)} />
            <ReportSelect id="report-staff-status" label="Staff status" value={selectValue(draft.staff_status_ids)} options={options.staff_statuses} onChange={(value) => setNumeric("staff_status_ids", value)} />
            <ReportSelect id="report-rank" label="Present rank" value={selectValue(draft.rank_ids)} options={options.rankings} onChange={(value) => setNumeric("rank_ids", value)} />
            <ReportSelect id="report-level" label="Level" value={selectValue(draft.levels)} options={options.levels} onChange={(value) => setNumeric("levels", value)} />
            <ReportSelect id="report-sex" label="Sex" value={selectValue(draft.sex)} options={options.sex} onChange={(value) => setString("sex", value)} />
            <AgeRange value={draft.age} errors={errors} onChange={(value) => onChange({ ...draft, age: value })} />
            <DateRange name="appointment_date" label="First appointment" value={draft.appointment_date} error={errors["appointment_date.to"]} onChange={(value) => onChange({ ...draft, appointment_date: value })} />
            <DateRange name="date_of_birth" label="Date of birth" value={draft.date_of_birth} error={errors["date_of_birth.to"]} onChange={(value) => onChange({ ...draft, date_of_birth: value })} />
          </FilterGroup>

          <FilterGroup title="Personal & medical" count={counts.personal}>
            <ReportSelect id="report-blood-group" label="Blood group" value={selectValue(draft.blood_groups)} options={options.blood_groups} onChange={(value) => setString("blood_groups", value)} />
            <ReportSelect id="report-genotype" label="Genotype" value={selectValue(draft.genotypes)} options={options.genotypes} onChange={(value) => setString("genotypes", value)} />
            <ReportSelect id="report-marital-status" label="Marital status" value={selectValue(draft.marital_statuses)} options={options.marital_statuses} onChange={(value) => setString("marital_statuses", value)} />
          </FilterGroup>

          <FilterGroup title="Posting" count={counts.posting} open={counts.posting > 0}>
            <PostingFilterFields
              value={postingFilterFromCriteria(draft)}
              onChange={(value) => onChange(criteriaWithPostingFilter(draft, value))}
              genericData={postingLookups}
              selectClassName={controlClass}
              labelClassName={labelClass}
            />
          </FilterGroup>

          <FilterGroup title="Organization" count={counts.organization}>
            <ReportSelect id="report-directorate" label="Directorate" value={selectValue(draft.directorate_ids)} options={options.directorates} onChange={(value) => setNumeric("directorate_ids", value)} />
            <ReportSelect id="report-department" label="Department" value={selectValue(draft.departments)} options={options.departments} onChange={(value) => setString("departments", value)} />
            <ReportSelect id="report-work-distribution" label="Work distribution" value={selectValue(draft.work_distribution_ids)} options={options.work_distributions} onChange={(value) => setNumeric("work_distribution_ids", value)} />
          </FilterGroup>

          <FilterGroup title="Account & data quality" count={counts.quality}>
            <ReportSelect id="report-missing" label="Missing information" value={selectValue(draft.missing_fields)} options={options.missing_fields} onChange={(value) => setString("missing_fields", value)} />
            <BooleanSelect id="report-verified" label="Verified" value={draft.verified} onChange={(value) => setBoolean("verified", value)} />
            <BooleanSelect id="report-has-email" label="Has work email" value={draft.has_email} onChange={(value) => setBoolean("has_email", value)} />
            <BooleanSelect id="report-has-photo" label="Has photo" value={draft.has_photo} onChange={(value) => setBoolean("has_photo", value)} />
            <BooleanSelect id="report-has-education" label="Has education record" value={draft.has_education} onChange={(value) => setBoolean("has_education", value)} />
            <DateRange name="last_login" label="Last login" value={draft.last_login} error={errors["last_login.to"]} onChange={(value) => onChange({ ...draft, last_login: value })} />
            <DateRange name="record_created" label="Record created" value={draft.record_created} error={errors["record_created.to"]} onChange={(value) => onChange({ ...draft, record_created: value })} />
          </FilterGroup>
        </div>

        <div className="px-4 pb-4">
          <FilterActions
            showReset={showReset}
            onReset={onReset}
            hasPendingChanges={hasPendingChanges}
            submitDisabled={hasErrors}
            className="mt-0"
          />
          {hasErrors ? (
            <p className="mt-2 text-xs text-red-600">Fix the highlighted filters to search.</p>
          ) : null}
        </div>
      </form>
    </aside>
  );
}
