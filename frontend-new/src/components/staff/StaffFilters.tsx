import React from "react";
import { Filter } from "lucide-react";
import { SearchField } from "@/components/ui/SearchField";
import { FilterActions } from "@/components/ui/FilterActions";
import { useDraftFilters } from "@/hooks/useDraftFilters";
import { StaffFilters as IStaffFilters } from "@/lib/api/staff";
import { useGenericData } from "@/lib/api/statistics";
import { PostingFilterFields } from "@/components/staff/PostingFilterFields";
import type { PostingFilterValue } from "@/lib/helpers/postingLocation";

interface StaffFiltersProps {
  filters: IStaffFilters & { search?: string };
  onFiltersChange: (filters: IStaffFilters & { search?: string }) => void;
  onClear: () => void;
}

export const StaffFilters: React.FC<StaffFiltersProps> = ({
  filters,
  onFiltersChange,
  onClear,
}) => {
  const { data: genericData, isLoading: isLoadingGeneric } = useGenericData();

  // Edits stay in a draft until the user clicks Search
  const { draft, setDraft, submit, hasPendingChanges } = useDraftFilters(
    filters,
    onFiltersChange,
  );

  const handleSearchChange = (value: string) => {
    setDraft((prev) => ({ ...prev, search: value || undefined }));
  };

  const handleFilterChange = (
    key: keyof IStaffFilters,
    value: string | number,
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value || undefined }));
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

  const hasActiveFilters = Object.values(filters).some(
    (val) => val !== undefined && val !== "",
  );

  // Count active filters
  const activeFilterCount = Object.values(filters).filter(
    (val) => val !== undefined && val !== "",
  ).length;

  return (
    <div className="p-4 bg-white border rounded-lg shadow-sm border-slate-200">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Filter className="w-5 h-5 text-slate-600" />
          <h3 className="font-medium text-slate-900">Filters</h3>
          {activeFilterCount > 0 && (
            <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-ncos-green-100 text-ncos-green-800">
              {activeFilterCount} active
            </span>
          )}
        </div>
      </div>

      <form onSubmit={submit}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {/* Search */}
        <SearchField
          className="md:col-span-2"
          value={draft.search}
          onChange={handleSearchChange}
          placeholder="Search by name, service no, email, file no, ippis..."
        />

        {/* Status */}
        <div>
          <label className="block mb-1 text-sm font-medium text-slate-700">
            Status
          </label>
          <select
            value={
              draft.status === 1 ? "active" : (draft.staff_status_id ?? "")
            }
            onChange={(e) => {
              const value = e.target.value;
              // "Active" counts like the dashboard (status = 1); the others are exit statuses.
              setDraft((prev) => ({
                ...prev,
                status: value === "active" ? 1 : undefined,
                staff_status_id:
                  value && value !== "active" ? Number(value) : undefined,
              }));
            }}
            className="w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            {genericData?.statuses?.map((status) => (
              <option key={status.id} value={status.id}>
                {status.name}
              </option>
            ))}
          </select>
        </div>

        {/* Gender */}
        <div>
          <label className="block mb-1 text-sm font-medium text-slate-700">
            Gender
          </label>
          <select
            value={draft.sex || ""}
            onChange={(e) => handleFilterChange("sex", e.target.value)}
            className="w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500"
          >
            <option value="">All Genders</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
        </div>

        {/* Posting */}
        <div className="pt-2 border-t md:col-span-2 lg:col-span-4 border-slate-100">
          <p className="text-xs font-semibold tracking-wide uppercase text-slate-500">
            Posting
          </p>
        </div>
        <PostingFilterFields
          value={postingValue}
          onChange={handlePostingChange}
          genericData={genericData}
          disabled={isLoadingGeneric}
        />
        <div className="hidden lg:block lg:col-span-4 border-t border-slate-100" />

        {/* Work Distribution */}
        <div>
          <label className="block mb-1 text-sm font-medium text-slate-700">
            Work Distribution
          </label>
          <select
            value={draft.work_distribution_id ?? ""}
            onChange={(e) =>
              handleFilterChange(
                "work_distribution_id",
                e.target.value ? Number(e.target.value) : "",
              )
            }
            className="w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500"
          >
            <option value="">All Work Distributions</option>
            {genericData?.work_distributions?.map((work) => (
              <option key={work.id} value={work.id}>
                {work.name}
              </option>
            ))}
          </select>
        </div>

        {/* Present Rank */}
        <div>
          <label className="block mb-1 text-sm font-medium text-slate-700">
            Present Rank
          </label>
          <select
            value={draft.present_rank || ""}
            onChange={(e) => handleFilterChange("present_rank", e.target.value)}
            disabled={isLoadingGeneric}
            className="w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 disabled:opacity-50"
          >
            <option value="">All Ranks</option>
            {genericData?.rankings?.map((rank) => (
              <option key={rank.id} value={rank.id}>
                {rank.title}
              </option>
            ))}
          </select>
        </div>

        {/* Initial Rank */}
        <div>
          <label className="block mb-1 text-sm font-medium text-slate-700">
            Initial Rank
          </label>
          <select
            value={draft.initial_rank || ""}
            onChange={(e) => handleFilterChange("initial_rank", e.target.value)}
            disabled={isLoadingGeneric}
            className="w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 disabled:opacity-50"
          >
            <option value="">All Ranks</option>
            {genericData?.rankings?.map((rank) => (
              <option key={rank.id} value={rank.id}>
                {rank.title}
              </option>
            ))}
          </select>
        </div>

        {/* Level */}
        <div>
          <label className="block mb-1 text-sm font-medium text-slate-700">
            Level
          </label>
          <select
            value={draft.level || ""}
            onChange={(e) =>
              handleFilterChange(
                "level",
                e.target.value ? Number(e.target.value) : "",
              )
            }
            disabled={isLoadingGeneric}
            className="w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 disabled:opacity-50"
          >
            <option value="">All Levels</option>
            {genericData?.levels?.map((level) => (
              <option key={level.id} value={level.level_number}>
                {level.level}
              </option>
            ))}
          </select>
        </div>

        {/* Age Range */}
        <div>
          <label className="block mb-1 text-sm font-medium text-slate-700">
            Age Range
          </label>
          <select
            value={draft.age_range || ""}
            onChange={(e) => handleFilterChange("age_range", e.target.value)}
            className="w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500"
          >
            <option value="">All Ages</option>
            <option value="18-25">18 - 25 years</option>
            <option value="26-35">26 - 35 years</option>
            <option value="36-45">36 - 45 years</option>
            <option value="46-55">46 - 55 years</option>
            <option value="56-60">56 - 60 years</option>
            <option value="60+">60+ years</option>
          </select>
        </div>

        {/* Directorates */}
        <div>
          <label className="block mb-1 text-sm font-medium text-slate-700">
            Directorates
          </label>
          <select
            value={draft.directorate_id || ""}
            onChange={(e) =>
              handleFilterChange(
                "directorate_id",
                e.target.value ? Number(e.target.value) : "",
              )
            }
            disabled={isLoadingGeneric}
            className="w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 disabled:opacity-50"
          >
            <option value="">All Directorates</option>
            {genericData?.directorates?.map((directorate) => (
              <option key={directorate.id} value={directorate.id}>
                {directorate.name}
              </option>
            ))}
          </select>
        </div>

      </div>
      <FilterActions
        showReset={hasActiveFilters}
        onReset={onClear}
        hasPendingChanges={hasPendingChanges}
      />
      </form>
    </div>
  );
};
