import { StaffReportDetailModal, StaffReportExportModal, StaffReportFilters, StaffReportSummaryView, StaffReportTable } from "@/components/staff-reports";
import { serverCriteriaErrors, validateCriteria } from "@/components/staff-reports/criteriaValidation";
import { PER_PAGE_OPTIONS } from "@/components/staff-reports/StaffReportTable";
import { Button } from "@/components/ui/button";
import { ListErrorState } from "@/components/ui/ListErrorState";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDraftFilters } from "@/hooks/useDraftFilters";
import { getErrorMessage, getErrorStatus } from "@/lib/api/errors";
import { useStaffReport, useStaffReportOptions, type StaffReportCriteria, type StaffReportOptions, type StaffReportRequest, type StaffReportRow } from "@/lib/api/staff-reports";
import {
  describePostingFilter,
  postingFilterFromCriteria,
  postingLookupsFromReportOptions,
} from "@/lib/helpers/postingLocation";
import { AlertTriangle, BarChart3, Download, Filter, FilterX, List, RefreshCw, ShieldAlert, X } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

type ReportView = "summary" | "details";
type SortDirection = "asc" | "desc";

const SORT_FIELDS = ["service_no", "full_name", "date_of_first_appointment", "level", "last_login", "status"];
const DEFAULT_SORT = { field: "service_no", direction: "asc" as SortDirection };
const DEFAULT_PAGE_SIZE = 25;
const POSTING_KEYS: Array<keyof StaffReportCriteria> = ["posting_categories", "zone_ids", "state_ids", "prison_ids", "training_institute_ids"];

/** Applied filters live in the URL as JSON, so refresh, back and shared links keep the report. */
function parseCriteria(raw: string): StaffReportCriteria {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as StaffReportCriteria) : {};
  } catch {
    return {};
  }
}

function positiveInt(raw: string | null, fallback: number) {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function describeFilters(criteria: StaffReportCriteria, options?: StaffReportOptions) {
  if (!options) return [];
  const filters: Array<{ key: keyof StaffReportCriteria; label: string }> = [];
  const optionFilters: Array<[keyof StaffReportCriteria, string, typeof options.statuses]> = [
    ["statuses", "Account status", options.statuses], ["staff_status_ids", "Staff status", options.staff_statuses],
    ["sex", "Sex", options.sex], ["directorate_ids", "Directorate", options.directorates],
    ["work_distribution_ids", "Work distribution", options.work_distributions],
    ["rank_ids", "Rank", options.rankings], ["levels", "Level", options.levels], ["departments", "Department", options.departments],
    ["blood_groups", "Blood group", options.blood_groups], ["genotypes", "Genotype", options.genotypes],
    ["marital_statuses", "Marital status", options.marital_statuses], ["missing_fields", "Missing", options.missing_fields],
  ];

  if (criteria.search) filters.push({ key: "search", label: `Search: ${criteria.search}` });
  const posting = describePostingFilter(postingFilterFromCriteria(criteria), postingLookupsFromReportOptions(options));
  if (posting) filters.push({ key: "posting_categories", label: `Posting: ${posting}` });
  optionFilters.forEach(([key, label, choices]) => {
    const value = (criteria[key] as Array<number | string> | undefined)?.[0];
    if (value !== undefined) filters.push({ key, label: `${label}: ${choices.find((choice) => String(choice.id) === String(value))?.name ?? value}` });
  });
  if (criteria.age?.min !== undefined || criteria.age?.max !== undefined) filters.push({ key: "age", label: `Age: ${criteria.age.min ?? "any"}â€“${criteria.age.max ?? "any"}` });

  const dates: Array<[keyof StaffReportCriteria, string, { from?: string; to?: string } | undefined]> = [
    ["appointment_date", "First appointment", criteria.appointment_date], ["date_of_birth", "Date of birth", criteria.date_of_birth],
    ["last_login", "Last login", criteria.last_login], ["record_created", "Record created", criteria.record_created],
  ];
  dates.forEach(([key, label, value]) => {
    if (value?.from || value?.to) filters.push({ key, label: `${label}: ${value.from ?? "any"} to ${value.to ?? "any"}` });
  });

  const booleans: Array<[keyof StaffReportCriteria, string, boolean | undefined]> = [
    ["verified", "Verified", criteria.verified], ["has_email", "Has email", criteria.has_email],
    ["has_photo", "Has photo", criteria.has_photo], ["has_education", "Has education", criteria.has_education],
  ];
  booleans.forEach(([key, label, value]) => {
    if (value !== undefined) filters.push({ key, label: `${label}: ${value ? "Yes" : "No"}` });
  });
  if (criteria.never_logged_in) filters.push({ key: "never_logged_in", label: "Never logged in" });

  return filters;
}

function FiltersSkeleton() {
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-label="Loading filters">
      {[...Array(6)].map((_, index) => <div key={index} className="h-9 animate-pulse rounded-lg bg-slate-100" />)}
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className="space-y-5" aria-label="Loading statistics">
      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @5xl:grid-cols-6">
        {[...Array(6)].map((_, index) => <div key={index} className="h-32 animate-pulse rounded-lg bg-slate-100" />)}
      </div>
      <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
        {[...Array(3)].map((_, index) => <div key={index} className="h-64 animate-pulse rounded-lg bg-slate-100" />)}
      </div>
    </div>
  );
}

export default function StaffReports() {
  const [params, setParams] = useSearchParams();
  const filtersParam = params.get("filters") ?? "";
  const applied = useMemo(() => parseCriteria(filtersParam), [filtersParam]);
  const activeView: ReportView = params.get("view") === "details" ? "details" : "summary";
  const page = positiveInt(params.get("page"), 1);
  const requestedSize = positiveInt(params.get("size"), DEFAULT_PAGE_SIZE);
  const perPage = (PER_PAGE_OPTIONS as readonly number[]).includes(requestedSize) ? requestedSize : DEFAULT_PAGE_SIZE;
  const [rawSortField, rawSortDirection] = (params.get("sort") ?? "").split(":");
  const sortField = SORT_FIELDS.includes(rawSortField) ? rawSortField : DEFAULT_SORT.field;
  const sortDirection: SortDirection = rawSortDirection === "desc" ? "desc" : "asc";

  const [filtersOpen, setFiltersOpen] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches);
  const [selected, setSelected] = useState<StaffReportRow>();
  const [showExport, setShowExport] = useState(false);
  const captureRef = useRef<HTMLDivElement>(null);

  /** Merge changes into the URL; empty values and defaults are removed to keep links short. */
  const updateParams = useCallback((changes: Record<string, string | undefined>, push = false) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
      return next;
    }, { replace: !push });
  }, [setParams]);

  const applyCriteria = useCallback((next: StaffReportCriteria) => {
    const search = next.search?.trim();
    const cleaned = { ...next, search: search || undefined };
    const hasValues = Object.values(cleaned).some((value) => value !== undefined);
    updateParams({ filters: hasValues ? JSON.stringify(cleaned) : undefined, page: undefined }, true);
  }, [updateParams]);

  const { draft, setDraft, submit, hasPendingChanges } = useDraftFilters<StaffReportCriteria>(applied, applyCriteria);

  const optionsQuery = useStaffReportOptions();
  const options = optionsQuery.data;

  // Each tab has its own request so switching tabs reuses the cached result.
  const summaryRequest = useMemo<StaffReportRequest>(() => ({ criteria: applied, include: ["summary"] }), [applied]);
  const detailsRequest = useMemo<StaffReportRequest>(
    () => ({ criteria: applied, include: ["details"], page: { number: page, size: perPage }, sort: [{ field: sortField, direction: sortDirection }] }),
    [applied, page, perPage, sortField, sortDirection],
  );
  const summaryQuery = useStaffReport(summaryRequest, activeView === "summary");
  const detailsQuery = useStaffReport(detailsRequest, activeView === "details");
  const activeQuery = activeView === "summary" ? summaryQuery : detailsQuery;
  const report = activeQuery.data;

  // While a tab loads for the first time, show the other tab's count for the same filters.
  const resultCount =
    (activeView === "summary"
      ? summaryQuery.data?.data.summary?.total_staff ?? (detailsQuery.isPlaceholderData ? undefined : detailsQuery.data?.data.details?.pagination.total)
      : detailsQuery.data?.data.details?.pagination.total ?? (summaryQuery.isPlaceholderData ? undefined : summaryQuery.data?.data.summary?.total_staff)) ?? 0;

  const appliedFilters = useMemo(() => describeFilters(applied, options), [applied, options]);
  const clientErrors = useMemo(() => validateCriteria(draft), [draft]);
  const filterErrors = useMemo(
    () => ({ ...(hasPendingChanges ? {} : serverCriteriaErrors(activeQuery.error)), ...clientErrors }),
    [activeQuery.error, clientErrors, hasPendingChanges],
  );

  const reset = () => {
    setDraft({});
    applyCriteria({});
  };
  const removeFilter = (key: keyof StaffReportCriteria) => {
    const keys = key === "posting_categories" ? POSTING_KEYS : [key];
    const next = { ...applied };
    keys.forEach((name) => delete next[name]);
    applyCriteria(next);
  };
  const changeSort = (field: string) => {
    const direction = sortField === field && sortDirection === "asc" ? "desc" : "asc";
    const isDefault = field === DEFAULT_SORT.field && direction === DEFAULT_SORT.direction;
    updateParams({ sort: isDefault ? undefined : `${field}:${direction}`, page: undefined });
  };
  const changeView = (view: string) => updateParams({ view: view === "details" ? "details" : undefined }, true);

  const noAccess = getErrorStatus(optionsQuery.error) === 403 || getErrorStatus(activeQuery.error) === 403;
  if (noAccess) {
    return (
      <div className="mx-auto max-w-7xl">
        <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-red-200 bg-white px-6 py-12 text-center">
          <div className="rounded-full bg-red-50 p-3"><ShieldAlert className="h-6 w-6 text-red-600" /></div>
          <h1 className="text-lg font-semibold text-slate-900">You don't have access to staff reports</h1>
          <p className="text-sm text-slate-600">Ask an administrator for the report permission if you need it.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl pb-8">
      {/* Header */}
      <div className="mb-6 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold text-slate-800">Staff Reports</h1>
          <p className="mt-1 text-slate-600">Workforce statistics, staff details and exports for your scope</p>
          {report?.meta ? (
            <p className="mt-1 text-xs text-slate-500">
              {report.meta.scope} Â· Generated {new Date(report.meta.generated_at).toLocaleString()}
            </p>
          ) : null}
        </div>
        <div className="grid w-full grid-cols-3 items-center gap-3 sm:w-max">
          <Button
            variant="outline"
            onClick={() => setFiltersOpen((visible) => !visible)}
            aria-expanded={filtersOpen}
            className="relative"
          >
            {filtersOpen ? <FilterX className="mr-2 h-4 w-4" /> : <Filter className="mr-2 h-4 w-4" />}
            Filters
            {appliedFilters.length > 0 ? (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-ncos-green-600 px-1 text-[10px] font-bold text-white">
                {appliedFilters.length}
              </span>
            ) : null}
          </Button>
          <Button variant="outline" onClick={() => activeQuery.refetch()} disabled={activeQuery.isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${activeQuery.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button onClick={() => setShowExport(true)} disabled={!resultCount || !options}>
            <Download className="mr-2 h-4 w-4" />
            Export
          </Button>
        </div>
      </div>

      <div className={`grid items-start gap-5 ${filtersOpen ? "lg:grid-cols-[18rem_minmax(0,1fr)] xl:grid-cols-[20rem_minmax(0,1fr)]" : "grid-cols-1"}`}>
        {filtersOpen ? (
          options ? (
            <StaffReportFilters
              draft={draft}
              options={options}
              errors={filterErrors}
              hasPendingChanges={hasPendingChanges}
              showReset={appliedFilters.length > 0 || hasPendingChanges}
              onChange={setDraft}
              onSubmit={(event) => {
                event?.preventDefault();
                if (Object.keys(clientErrors).length === 0) submit();
              }}
              onReset={reset}
              onClose={() => setFiltersOpen(false)}
            />
          ) : optionsQuery.isError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-white p-4 text-sm shadow-sm">
              <p className="flex items-center gap-2 font-semibold text-slate-900"><AlertTriangle className="h-4 w-4 text-red-600" />Filters could not be loaded</p>
              <p className="mt-1 text-slate-600">{getErrorMessage(optionsQuery.error)}</p>
              <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => optionsQuery.refetch()} disabled={optionsQuery.isFetching}>
                <RefreshCw className={`mr-1.5 h-4 w-4 ${optionsQuery.isFetching ? "animate-spin" : ""}`} />
                Try again
              </Button>
            </div>
          ) : (
            <FiltersSkeleton />
          )
        ) : null}

        <main className="@container min-w-0 space-y-4">
          {appliedFilters.length > 0 ? (
            <section className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm" aria-label="Applied filters">
              <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Applied</span>
              {appliedFilters.map((filter) => (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => removeFilter(filter.key)}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-ncos-green-200 bg-ncos-green-50 px-3 py-1.5 text-xs font-medium text-ncos-green-900 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ncos-green-500"
                  aria-label={`Remove ${filter.label} filter`}
                  title={filter.label}
                >
                  <span className="truncate">{filter.label}</span>
                  <X className="h-3.5 w-3.5 shrink-0" />
                </button>
              ))}
              <button type="button" onClick={reset} className="ml-auto whitespace-nowrap px-2 py-1 text-xs font-semibold text-slate-500 hover:text-red-700">
                Clear all
              </button>
            </section>
          ) : null}

          <Tabs value={activeView} onValueChange={changeView}>
            <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-2 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <TabsList ariaLabel="Report view" className="w-full sm:w-auto">
                <TabsTrigger value="summary" className="flex-1 sm:flex-none"><BarChart3 className="mr-2 h-4 w-4" />Statistics</TabsTrigger>
                <TabsTrigger value="details" className="flex-1 sm:flex-none"><List className="mr-2 h-4 w-4" />Details</TabsTrigger>
              </TabsList>
              <p className="whitespace-nowrap px-2 text-sm text-slate-600">
                <span className="font-semibold text-slate-900">{resultCount.toLocaleString()}</span> matching staff
              </p>
            </div>

            <div ref={captureRef} className="mt-4">
              {activeQuery.isError && !activeQuery.data ? (
                <ListErrorState
                  error={activeQuery.error}
                  onRetry={() => activeQuery.refetch()}
                  isRetrying={activeQuery.isFetching}
                  subject="report"
                />
              ) : (
                <>
                  <TabsContent value="summary">
                    {summaryQuery.data?.data.summary ? (
                      <div className={`transition-opacity ${summaryQuery.isFetching ? "opacity-60" : ""}`} aria-busy={summaryQuery.isFetching}>
                        <StaffReportSummaryView summary={summaryQuery.data.data.summary} />
                      </div>
                    ) : (
                      <SummarySkeleton />
                    )}
                  </TabsContent>
                  <TabsContent value="details">
                    <section className="space-y-3">
                      <div>
                        <h2 className="text-lg font-semibold text-slate-900">Staff details</h2>
                        <p className="text-sm text-slate-500">Select a row to see the full record.</p>
                      </div>
                      <StaffReportTable
                        details={detailsQuery.data?.data.details}
                        isLoading={detailsQuery.isLoading}
                        isFetching={detailsQuery.isFetching}
                        sortField={sortField}
                        sortDirection={sortDirection}
                        perPage={perPage}
                        onSort={changeSort}
                        onPageChange={(next) => updateParams({ page: next > 1 ? String(next) : undefined })}
                        onPerPageChange={(size) => updateParams({ size: size === DEFAULT_PAGE_SIZE ? undefined : String(size), page: undefined })}
                        onView={setSelected}
                      />
                    </section>
                  </TabsContent>
                </>
              )}
            </div>
          </Tabs>
        </main>
      </div>

      <StaffReportDetailModal serviceNo={selected?.id} onClose={() => setSelected(undefined)} />
      {showExport && options ? (
        <StaffReportExportModal
          onClose={() => setShowExport(false)}
          columns={options.columns}
          formats={options.formats}
          request={detailsRequest}
          captureTarget={captureRef}
          activeView={activeView}
          rowCount={resultCount}
          pdfRowLimit={options.pdf_row_limit}
        />
      ) : null}
    </div>
  );
}
