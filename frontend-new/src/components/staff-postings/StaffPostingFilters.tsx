import React from "react";
import { Filter } from "lucide-react";
import { SearchField } from "@/components/ui/SearchField";
import { FilterActions } from "@/components/ui/FilterActions";
import { useDraftFilters } from "@/hooks/useDraftFilters";
import { useGenericData } from "@/lib/api/statistics";
import { PostingFilterFields } from "@/components/staff/PostingFilterFields";
import type { PostingFilterValue } from "@/lib/helpers/postingLocation";
import {
  STAFF_POSTING_STATUS_OPTIONS,
  type StaffPostingFilters as IStaffPostingFilters,
} from "@/lib/api/staff-postings";

interface StaffPostingFiltersProps {
  filters: IStaffPostingFilters;
  onFiltersChange: (filters: IStaffPostingFilters) => void;
  onClear: () => void;
}

export const StaffPostingFilters: React.FC<StaffPostingFiltersProps> = ({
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
    key: keyof IStaffPostingFilters,
    value: string | number,
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value || undefined }));
  };

  const postingValue: PostingFilterValue = {
    posting_category:
      draft.posting_category as PostingFilterValue["posting_category"],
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
            placeholder="Search by name, service no, station, location..."
          />

          {/* Status */}
          <div>
            <label className="block mb-1 text-sm font-medium text-slate-700">
              Status
            </label>
            <select
              value={draft.status ?? ""}
              onChange={(e) => handleFilterChange("status", e.target.value)}
              className="w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500"
            >
              <option value="">All Statuses</option>
              {STAFF_POSTING_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Posted To (+ sub-filters) on its own line */}
        <div className="grid grid-cols-1 gap-4 mt-4 md:grid-cols-2 lg:grid-cols-4">
          <PostingFilterFields
            value={postingValue}
            onChange={handlePostingChange}
            genericData={genericData}
            disabled={isLoadingGeneric}
            allowNotPosted={false}
          />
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
