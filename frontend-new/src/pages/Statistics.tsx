import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Clock,
  FileCheck,
  Filter,
  FilterX,
  GraduationCap,
  MapPin,
  RefreshCw,
  UserCheck,
  Users,
} from "lucide-react";
import { PostingFilterFields } from "@/components/staff/PostingFilterFields";
import { FilterActions } from "@/components/ui/FilterActions";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDraftFilters } from "@/hooks/useDraftFilters";
import { getErrorMessage, getErrorStatus } from "@/lib/api/errors";
import type { PostingFilterValue } from "@/lib/helpers/postingLocation";
import {
  StatCard,
  PieChartCard,
  BarChartCard,
  TrendChart,
  ChartSkeleton,
  StatCardsGridSkeleton,
  StatisticsPageSkeleton,
  FilterSelect,
} from "@/components/statistics";
import {
  useGenericData,
  useStatisticsSection,
  statisticsQueryKeys,
  CHART_COLORS,
  type StatItem,
  type StatisticsFilters,
  type StatisticsSection,
} from "@/lib/api/statistics";

const AGE_RANGES = [
  { value: "under-18", label: "Under 18" },
  { value: "18-24", label: "18-24" },
  { value: "25-34", label: "25-34" },
  { value: "35-44", label: "35-44" },
  { value: "45-54", label: "45-54" },
  { value: "55-59", label: "55-59" },
  { value: "60+", label: "60+" },
];

const FIRST_YEAR = 1960;
const currentYear = new Date().getFullYear();
const YEARS = Array.from(
  { length: currentYear - FIRST_YEAR + 1 },
  (_, i) => FIRST_YEAR + i,
);

const TABS: { value: StatisticsSection; label: string; icon: typeof Users }[] =
  [
    { value: "overview", label: "Overview", icon: BarChart3 },
    { value: "demographics", label: "Demographics", icon: Users },
    { value: "locations", label: "Locations", icon: MapPin },
    { value: "ranks", label: "Ranks", icon: GraduationCap },
    { value: "eligibility", label: "Eligibility", icon: Clock },
    { value: "documents", label: "Documents", icon: FileCheck },
  ];

/** Filters kept in the URL, so a refresh or shared link keeps the view. */
const STRING_FILTER_KEYS = [
  "state_of_origin",
  "posting_category",
  "sex",
  "present_rank",
  "initial_rank",
  "level",
  "age_range",
  "year_from",
  "year_to",
  "marital_status",
] as const;

const NUMERIC_FILTER_KEYS = [
  "posting_state_id",
  "zone_id",
  "prison",
  "training_institute_id",
  "directorate_id",
  "staff_status_id",
  "work_distribution_id",
] as const;

const POSTING_KEYS = [
  "posting_category",
  "zone_id",
  "posting_state_id",
  "prison",
  "training_institute_id",
] as const;

function filtersFromParams(params: URLSearchParams): StatisticsFilters {
  const filters: Record<string, string | number> = {};
  for (const key of STRING_FILTER_KEYS) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }
  for (const key of NUMERIC_FILTER_KEYS) {
    const value = Number(params.get(key));
    if (Number.isFinite(value) && value > 0) filters[key] = value;
  }
  return filters as StatisticsFilters;
}

function isTab(value: string | null): value is StatisticsSection {
  return TABS.some((tab) => tab.value === value);
}

function statisticsErrorMessage(error: unknown): string {
  if (getErrorStatus(error) === 403) {
    return "You don't have access to these statistics.";
  }
  if (getErrorStatus(error) === 0) {
    return "The server could not be reached. Check your connection and try again.";
  }
  return getErrorMessage(error, "These statistics could not be loaded.");
}

const ErrorPanel: React.FC<{
  error: unknown;
  onRetry: () => void;
  title?: string;
}> = ({ error, onRetry, title = "Statistics could not be loaded." }) => (
  <div
    role="alert"
    className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between"
  >
    <div className="flex items-start gap-3">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5">{statisticsErrorMessage(error)}</p>
      </div>
    </div>
    {/* Retrying can't fix missing access or invalid filters */}
    {![403, 422].includes(getErrorStatus(error) ?? 0) && (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRetry}
        className="border-red-300 bg-white text-red-700 hover:bg-red-100"
      >
        <RefreshCw className="mr-1.5 h-4 w-4" />
        Try again
      </Button>
    )}
  </div>
);

/**
 * Renders a tab's charts once its data is there, an error with Retry if the
 * request failed, and a skeleton while the first request runs.
 */
function SectionBody<T>({
  query,
  skeleton,
  children,
}: {
  query: {
    data: T | undefined;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  skeleton: React.ReactNode;
  children: (data: T) => React.ReactNode;
}) {
  return (
    <>
      {query.isError && (
        <ErrorPanel error={query.error} onRetry={() => query.refetch()} />
      )}
      {query.data !== undefined
        ? children(query.data)
        : !query.isError && skeleton}
    </>
  );
}

const SummaryCards: React.FC<{ items: StatItem[]; of: string }> = ({
  items,
  of,
}) => (
  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
    {items.map((item) => (
      <div
        key={item.label}
        className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
      >
        <p className="text-sm text-slate-500">{item.label}</p>
        <p className="mt-1 text-2xl font-bold text-slate-900">
          {item.count.toLocaleString()}
        </p>
        <p className="text-xs text-slate-400">
          {item.percentage.toFixed(1)}% of {of}
        </p>
      </div>
    ))}
  </div>
);

const twoChartSkeleton = (
  <div className="grid gap-6 lg:grid-cols-2">
    <ChartSkeleton type="bar" />
    <ChartSkeleton type="bar" />
  </div>
);

const Statistics: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showFilters, setShowFilters] = useState(false);

  const paramsKey = searchParams.toString();
  const filters = useMemo(
    () => filtersFromParams(new URLSearchParams(paramsKey)),
    [paramsKey],
  );
  const tabParam = searchParams.get("tab");
  const activeTab: StatisticsSection = isTab(tabParam) ? tabParam : "overview";

  const updateParams = (
    nextFilters: StatisticsFilters,
    tab: StatisticsSection,
  ) => {
    const params = new URLSearchParams();
    Object.entries(nextFilters).forEach(([key, value]) => {
      if (value !== undefined && value !== "") params.set(key, String(value));
    });
    if (tab !== "overview") params.set("tab", tab);
    setSearchParams(params);
  };

  const setFilters = (next: StatisticsFilters) => updateParams(next, activeTab);
  const setActiveTab = (tab: string) =>
    updateParams(filters, isTab(tab) ? tab : "overview");

  // The overview always loads; every other tab loads when it is opened.
  const overview = useStatisticsSection("overview", filters);
  const demographics = useStatisticsSection(
    "demographics",
    filters,
    activeTab === "demographics",
  );
  const locations = useStatisticsSection(
    "locations",
    filters,
    activeTab === "locations",
  );
  const ranks = useStatisticsSection("ranks", filters, activeTab === "ranks");
  const eligibility = useStatisticsSection(
    "eligibility",
    filters,
    activeTab === "eligibility",
  );
  const documents = useStatisticsSection(
    "documents",
    filters,
    activeTab === "documents",
  );

  const genericData = useGenericData();
  const lookups = genericData.data;

  const sectionKey = [...statisticsQueryKeys.all, "section"];
  const isFetching = useIsFetching({ queryKey: sectionKey }) > 0;
  const refreshAll = () =>
    queryClient.invalidateQueries({ queryKey: sectionKey });

  // Filter edits stay in a draft until the user clicks Search
  const {
    draft,
    setDraft,
    submit: applyFilters,
    hasPendingChanges,
  } = useDraftFilters(filters, setFilters);

  const setDraftValue = (key: keyof StatisticsFilters, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value || undefined }));
  };

  const setDraftNumber = (
    key: "directorate_id" | "staff_status_id" | "work_distribution_id",
    raw: string,
  ) => {
    setDraft((prev) => ({ ...prev, [key]: raw ? Number(raw) : undefined }));
  };

  const postingValue: PostingFilterValue = {
    posting_category: draft.posting_category,
    zone_id: draft.zone_id,
    posting_state_id: draft.posting_state_id,
    prison: draft.prison,
    training_institute_id: draft.training_institute_id,
  };

  const handlePostingChange = (next: PostingFilterValue) => {
    setDraft((prev) => ({
      ...prev,
      posting_category: undefined,
      zone_id: undefined,
      posting_state_id: undefined,
      prison: undefined,
      training_institute_id: undefined,
      ...next,
    }));
  };

  const yearFrom = draft.year_from ? Number(draft.year_from) : undefined;
  const yearTo = draft.year_to ? Number(draft.year_to) : undefined;
  const yearRangeError =
    yearFrom !== undefined && yearTo !== undefined && yearTo < yearFrom
      ? "Year To must be the same as or after Year From."
      : undefined;

  const handleSubmit = (event: React.FormEvent) => {
    if (yearRangeError) {
      event.preventDefault();
      return;
    }
    applyFilters(event);
  };

  // A posting choice is one filter, however many of its fields are set.
  const activeFilterCount = useMemo(() => {
    const entries = Object.entries(filters).filter(
      ([, value]) => value !== undefined && value !== "",
    );
    const postingSet = entries.some(([key]) =>
      (POSTING_KEYS as readonly string[]).includes(key),
    );
    const others = entries.filter(
      ([key]) => !(POSTING_KEYS as readonly string[]).includes(key),
    ).length;
    return others + (postingSet ? 1 : 0);
  }, [filters]);

  const selectClassName =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-ncos-green-500 focus:outline-none focus:ring-1 focus:ring-ncos-green-500 disabled:cursor-not-allowed disabled:opacity-50";

  const overviewData = overview.data;
  const stats = overviewData?.overview;

  return (
    <div>
      {/* Header */}
      <div className="sticky top-0 z-10 rounded-2xl border border-slate-200 bg-white/80 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                Workforce Statistics
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Comprehensive analytics and insights
                {stats?.filters_applied && (
                  <span className="ml-2 inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                    Filtered view
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={
                  showFilters || activeFilterCount > 0 ? "outline" : "ghost"
                }
                size="sm"
                onClick={() => setShowFilters(!showFilters)}
                aria-expanded={showFilters}
                aria-controls="statistics-filters"
                className={`relative ${
                  activeFilterCount > 0
                    ? "border-ncos-green-500 text-ncos-green-700"
                    : ""
                }`}
              >
                {showFilters ? (
                  <FilterX className="mr-1.5 h-4 w-4 text-red-700" />
                ) : (
                  <Filter className="mr-1.5 h-4 w-4" />
                )}
                {showFilters ? "Hide Filters" : "Filters"}
                {activeFilterCount > 0 && (
                  <span
                    className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-ncos-green-600 text-[10px] font-bold text-white"
                    aria-label={`${activeFilterCount} filters applied`}
                  >
                    {activeFilterCount}
                  </span>
                )}
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={refreshAll}
                disabled={isFetching}
              >
                <RefreshCw
                  className={`mr-1.5 h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
                />
                {isFetching ? "Refreshing" : "Refresh"}
              </Button>
            </div>
          </div>

          {/* Filters Panel */}
          {showFilters && (
            <div
              id="statistics-filters"
              className="mt-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
            >
              <h3 className="mb-3 text-sm font-medium text-slate-700">
                Filter Statistics
              </h3>

              {genericData.isError ? (
                <ErrorPanel
                  title="The filter options could not be loaded."
                  error={genericData.error}
                  onRetry={() => genericData.refetch()}
                />
              ) : !lookups ? (
                <p className="text-sm text-slate-500">
                  Loading filter options...
                </p>
              ) : (
                <form onSubmit={handleSubmit} noValidate>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    <PostingFilterFields
                      value={postingValue}
                      onChange={handlePostingChange}
                      genericData={lookups}
                      selectClassName={selectClassName}
                      labelClassName="mb-1.5 block text-xs font-medium text-slate-600"
                    />
                    <div className="col-span-full border-t border-slate-200" />

                    <FilterSelect
                      id="stat-state-of-origin"
                      label="State of Origin"
                      value={draft.state_of_origin}
                      onChange={(v) => setDraftValue("state_of_origin", v)}
                      placeholder="All States"
                      options={lookups.states.map((state) => ({
                        value: state.state,
                        label: state.state,
                      }))}
                    />
                    <FilterSelect
                      id="stat-sex"
                      label="Gender"
                      value={draft.sex}
                      onChange={(v) => setDraftValue("sex", v)}
                      placeholder="All Genders"
                      options={[
                        { value: "Male", label: "Male" },
                        { value: "Female", label: "Female" },
                      ]}
                    />
                    <FilterSelect
                      id="stat-marital-status"
                      label="Marital Status"
                      value={draft.marital_status}
                      onChange={(v) => setDraftValue("marital_status", v)}
                      placeholder="All Statuses"
                      options={lookups.marital_statuses.map((status) => ({
                        value: status.name,
                        label: status.name,
                      }))}
                    />
                    <FilterSelect
                      id="stat-present-rank"
                      label="Present Rank"
                      value={draft.present_rank}
                      onChange={(v) => setDraftValue("present_rank", v)}
                      placeholder="All Ranks"
                      options={lookups.rankings.map((rank) => ({
                        value: rank.id,
                        label: rank.title,
                      }))}
                    />
                    <FilterSelect
                      id="stat-initial-rank"
                      label="Initial Rank"
                      value={draft.initial_rank}
                      onChange={(v) => setDraftValue("initial_rank", v)}
                      placeholder="All Initial Ranks"
                      options={lookups.rankings.map((rank) => ({
                        value: rank.id,
                        label: rank.title,
                      }))}
                    />
                    <FilterSelect
                      id="stat-level"
                      label="Level"
                      value={draft.level}
                      onChange={(v) => setDraftValue("level", v)}
                      placeholder="All Levels"
                      options={lookups.levels.map((level) => ({
                        value: level.level_number,
                        label: level.level,
                      }))}
                    />
                    <FilterSelect
                      id="stat-age-range"
                      label="Age Range"
                      value={draft.age_range}
                      onChange={(v) => setDraftValue("age_range", v)}
                      placeholder="All Ages"
                      options={AGE_RANGES}
                    />
                    <FilterSelect
                      id="stat-directorate"
                      label="Directorates"
                      value={draft.directorate_id}
                      onChange={(v) => setDraftNumber("directorate_id", v)}
                      placeholder="All directorates"
                      options={lookups.directorates.map((item) => ({
                        value: item.id,
                        label: item.name,
                      }))}
                    />
                    <FilterSelect
                      id="stat-staff-status"
                      label="Statuses"
                      value={draft.staff_status_id}
                      onChange={(v) => setDraftNumber("staff_status_id", v)}
                      placeholder="All statuses"
                      options={lookups.statuses.map((item) => ({
                        value: item.id,
                        label: item.name,
                      }))}
                    />
                    <FilterSelect
                      id="stat-work-distribution"
                      label="Work Distribution"
                      value={draft.work_distribution_id}
                      onChange={(v) =>
                        setDraftNumber("work_distribution_id", v)
                      }
                      placeholder="All Work Distributions"
                      options={lookups.work_distributions.map((item) => ({
                        value: item.id,
                        label: item.name,
                      }))}
                    />
                    <FilterSelect
                      id="stat-year-from"
                      label="Appointment Year From"
                      value={draft.year_from}
                      onChange={(v) => setDraftValue("year_from", v)}
                      placeholder="Any Year"
                      options={YEARS.filter(
                        (year) => yearTo === undefined || year <= yearTo,
                      ).map((year) => ({ value: year, label: String(year) }))}
                    />
                    <FilterSelect
                      id="stat-year-to"
                      label="Appointment Year To"
                      value={draft.year_to}
                      onChange={(v) => setDraftValue("year_to", v)}
                      placeholder="Any Year"
                      options={YEARS.filter(
                        (year) => yearFrom === undefined || year >= yearFrom,
                      ).map((year) => ({ value: year, label: String(year) }))}
                      error={yearRangeError}
                    />
                  </div>
                  <FilterActions
                    showReset={activeFilterCount > 0}
                    onReset={() => setFilters({})}
                    hasPendingChanges={hasPendingChanges}
                    submitDisabled={Boolean(yearRangeError)}
                  />
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main content: dims while new filters load instead of blanking */}
      <div
        className={`mx-auto mt-6 max-w-7xl transition-opacity ${
          isFetching && overviewData ? "opacity-60" : ""
        }`}
        aria-busy={isFetching}
      >
        {overview.isError && (
          <div className="mb-6">
            <ErrorPanel
              error={overview.error}
              onRetry={() => overview.refetch()}
            />
          </div>
        )}

        {!overviewData && !overview.isError ? (
          <StatisticsPageSkeleton />
        ) : (
          <>
            {overviewData ? (
              <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  title="Total Staff"
                  value={stats?.total_staff ?? 0}
                  subtitle="All registered personnel"
                  icon={Users}
                  color="emerald"
                />
                <StatCard
                  title="With Details"
                  value={stats?.staff_with_details ?? 0}
                  subtitle="Complete profiles"
                  icon={UserCheck}
                  color="blue"
                />
                <StatCard
                  title="Education Records"
                  value={stats?.education_records ?? 0}
                  subtitle="Qualifications tracked"
                  icon={GraduationCap}
                  color="violet"
                />
                <StatCard
                  title="Departments"
                  value={overviewData.department.length}
                  subtitle="Unique departments"
                  icon={Building2}
                  color="amber"
                />
              </div>
            ) : (
              <div className="mb-8">
                <StatCardsGridSkeleton />
              </div>
            )}

            <Tabs
              value={activeTab}
              onValueChange={setActiveTab}
              className="w-full"
            >
              <TabsList className="mb-6 grid w-full grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:grid-cols-3 lg:grid-cols-6">
                {TABS.map(({ value, label, icon: Icon }) => (
                  <TabsTrigger
                    key={value}
                    value={value}
                    className="text-xs sm:text-sm"
                  >
                    <Icon className="mr-1.5 hidden h-4 w-4 sm:block" />
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>

              <TabsContent value="overview" className="space-y-6">
                {overviewData && (
                  <>
                    <div className="grid gap-6 lg:grid-cols-2">
                      <PieChartCard
                        title="Gender Distribution"
                        subtitle="Staff breakdown by gender"
                        data={overviewData.gender}
                        colors={CHART_COLORS.gender}
                      />
                      <PieChartCard
                        title="Marital Status"
                        subtitle="Distribution by marital status"
                        data={overviewData.marital_status}
                        colors={CHART_COLORS.maritalStatus}
                      />
                    </div>

                    <div className="grid gap-6 lg:grid-cols-2">
                      <BarChartCard
                        title="Department Distribution"
                        subtitle="Staff across departments"
                        data={overviewData.department}
                        colors={CHART_COLORS.rank}
                        maxItems={10}
                        height={350}
                      />
                      <PieChartCard
                        title="Staff Status"
                        subtitle="Recorded HR statuses (suspension, study leave, retirement...)"
                        data={overviewData.staff_status}
                        colors={CHART_COLORS.primary}
                        innerRadius={50}
                        outerRadius={85}
                      />
                    </div>

                    <TrendChart
                      title="Appointment Trends"
                      subtitle="Staff appointments over time"
                      yearlyData={overviewData.appointment_by_year}
                      monthlyData={overviewData.appointment_by_month}
                      height={380}
                    />

                    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                      <h3 className="mb-4 text-lg font-semibold text-slate-900">
                        Appointment Summary
                      </h3>
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {[
                          {
                            label: "With Appointment Date",
                            value:
                              overviewData.appointment_summary.with_date.toLocaleString(),
                            className: "text-2xl text-emerald-600",
                          },
                          {
                            label: "Without Date",
                            value:
                              overviewData.appointment_summary.without_date.toLocaleString(),
                            className: "text-2xl text-amber-600",
                          },
                          {
                            label: "Earliest Appointment",
                            value: overviewData.appointment_summary.earliest
                              ? new Date(
                                  overviewData.appointment_summary.earliest,
                                ).toLocaleDateString()
                              : "N/A",
                            className: "text-lg text-slate-900",
                          },
                          {
                            label: "Latest Appointment",
                            value: overviewData.appointment_summary.latest
                              ? new Date(
                                  overviewData.appointment_summary.latest,
                                ).toLocaleDateString()
                              : "N/A",
                            className: "text-lg text-slate-900",
                          },
                        ].map((card) => (
                          <div
                            key={card.label}
                            className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
                          >
                            <p className="text-sm text-slate-500">
                              {card.label}
                            </p>
                            <p className={`mt-1 font-bold ${card.className}`}>
                              {card.value}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </TabsContent>

              <TabsContent value="demographics" className="space-y-6">
                <SectionBody query={demographics} skeleton={twoChartSkeleton}>
                  {(data) => (
                    <div className="grid gap-6 lg:grid-cols-2">
                      <PieChartCard
                        title="Age Distribution"
                        subtitle="Staff by age groups"
                        data={data.age_groups}
                        colors={CHART_COLORS.ageGroups}
                      />
                      <BarChartCard
                        title="Education Type"
                        subtitle="Qualification distribution"
                        data={data.education_type}
                        colors={CHART_COLORS.education}
                        layout="vertical"
                        maxItems={8}
                        height={300}
                      />
                      <BarChartCard
                        title="Grade Level"
                        subtitle="Staff by grade level"
                        data={data.level}
                        colors={CHART_COLORS.primary}
                        layout="vertical"
                        maxItems={12}
                        height={300}
                      />
                    </div>
                  )}
                </SectionBody>
              </TabsContent>

              <TabsContent value="locations" className="space-y-6">
                <SectionBody query={locations} skeleton={twoChartSkeleton}>
                  {(data) => (
                    <>
                      <div className="grid gap-6 lg:grid-cols-2">
                        <BarChartCard
                          title="State of Origin"
                          subtitle="Where staff come from"
                          data={data.state_of_origin}
                          colors={CHART_COLORS.states}
                          maxItems={10}
                          height={350}
                        />
                        <BarChartCard
                          title="Posted To"
                          subtitle="Headquarters, zonal, state, custodial and institute postings"
                          data={data.posting_category}
                          colors={CHART_COLORS.states}
                          maxItems={10}
                          height={350}
                        />
                        <BarChartCard
                          title="Posting State"
                          subtitle="State staff are currently posted to"
                          data={data.posting_state}
                          colors={CHART_COLORS.states}
                          maxItems={10}
                          height={350}
                        />
                        <BarChartCard
                          title="Zone Distribution"
                          subtitle="Staff by geopolitical zone"
                          data={data.zone}
                          colors={CHART_COLORS.states}
                          maxItems={8}
                          height={350}
                        />
                      </div>
                      <div className="grid gap-6 lg:grid-cols-2">
                        <BarChartCard
                          title="Custodial Center Distribution"
                          subtitle="Staff posted to each custodial center"
                          data={data.prison}
                          colors={CHART_COLORS.prison}
                          maxItems={10}
                          height={300}
                        />
                        <BarChartCard
                          title="LGA Distribution"
                          subtitle="Staff by Local Government Area"
                          data={data.lga}
                          colors={CHART_COLORS.lga}
                          maxItems={10}
                          height={300}
                        />
                      </div>
                    </>
                  )}
                </SectionBody>
              </TabsContent>

              <TabsContent value="ranks" className="space-y-6">
                <SectionBody query={ranks} skeleton={twoChartSkeleton}>
                  {(data) => (
                    <>
                      <BarChartCard
                        title="Present Rank Distribution"
                        subtitle="Staff count by current rank"
                        data={data.present_rank}
                        colors={CHART_COLORS.rank}
                        maxItems={15}
                        height={400}
                      />
                      <BarChartCard
                        title="Initial Rank Distribution"
                        subtitle="Staff by rank at appointment"
                        data={data.initial_rank}
                        colors={CHART_COLORS.rank}
                        maxItems={15}
                        height={400}
                      />
                    </>
                  )}
                </SectionBody>
              </TabsContent>

              <TabsContent value="eligibility" className="space-y-6">
                <SectionBody query={eligibility} skeleton={twoChartSkeleton}>
                  {(data) => (
                    <>
                      <div className="grid gap-6 lg:grid-cols-2">
                        <PieChartCard
                          title="Retirement Eligibility"
                          subtitle="By age: 57-58 eligible, 59+ due within a year"
                          data={data.retirement_eligibility}
                          colors={CHART_COLORS.eligibility}
                        />
                        <PieChartCard
                          title="Promotion Eligibility"
                          subtitle="By years in present rank (3+ eligible)"
                          data={data.promotion_eligibility}
                          colors={CHART_COLORS.eligibility}
                        />
                      </div>
                      <SummaryCards
                        items={data.retirement_eligibility}
                        of="staff"
                      />
                    </>
                  )}
                </SectionBody>
              </TabsContent>

              <TabsContent value="documents" className="space-y-6">
                <SectionBody query={documents} skeleton={twoChartSkeleton}>
                  {(data) => (
                    <>
                      <div className="grid gap-6 lg:grid-cols-2">
                        <PieChartCard
                          title="Document Verification"
                          subtitle="Verification status of staff documents"
                          data={data.document_verification}
                          colors={CHART_COLORS.documents}
                        />
                        <PieChartCard
                          title="Document Expiry"
                          subtitle="Expiry status of staff documents"
                          data={data.document_expiry}
                          colors={CHART_COLORS.documents}
                        />
                      </div>
                      <SummaryCards
                        items={data.document_verification}
                        of="documents"
                      />
                    </>
                  )}
                </SectionBody>
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>
    </div>
  );
};

export default Statistics;
