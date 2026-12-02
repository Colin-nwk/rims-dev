import React from "react";
import { Filter } from "lucide-react";
import { SearchField } from "@/components/ui/SearchField";
import { FilterActions } from "@/components/ui/FilterActions";
import { useDraftFilters } from "@/hooks/useDraftFilters";
import { useGenericData } from "@/lib/api/statistics";
import { PostingFilterFields } from "@/components/staff/PostingFilterFields";
import type { PostingFilterValue } from "@/lib/helpers/postingLocation";
import {
  type StaffDocumentFilters as StaffDocumentFiltersType,
  getStaffDocumentTypeSelectEntries,
} from "@/lib/api/staff-documents";

interface StaffDocumentFiltersProps {
  filters: StaffDocumentFiltersType & { search?: string };
  onFiltersChange: (
    filters: StaffDocumentFiltersType & { search?: string },
  ) => void;
  onClear: () => void;
  /** Show the "Posted To" location filters (admin view only). */
  showLocation?: boolean;
}

const INPUT_CLASS =
  "w-full px-3 py-2 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500";
const LABEL_CLASS = "block mb-1 text-sm font-medium text-slate-700";

/**
 * "Posted To" filters. A separate component so the self-service page, which
 * hides them, never loads the location lookups.
 */
function StaffDocumentLocationFilters({
  value,
  onChange,
}: {
  value: PostingFilterValue;
  onChange: (next: PostingFilterValue) => void;
}) {
  const { data: genericData, isLoading: isLoadingGeneric } = useGenericData();

  return (
    <div className="grid grid-cols-1 gap-4 mt-4 md:grid-cols-2 lg:grid-cols-5">
      <PostingFilterFields
        value={value}
        onChange={onChange}
        genericData={genericData}
        disabled={isLoadingGeneric}
        allowNotPosted={false}
      />
    </div>
  );
}

export function StaffDocumentFilters({
  filters,
  onFiltersChange,
  onClear,
  showLocation = true,
}: StaffDocumentFiltersProps) {

  // Edits stay in a draft until the user clicks Search
  const { draft, setDraft, submit, hasPendingChanges } = useDraftFilters(
    filters,
    onFiltersChange,
  );

  const handleSearchChange = (value: string) => {
    setDraft((prev) => ({ ...prev, search: value || undefined }));
  };

  const handleFilterChange = (
    key: keyof StaffDocumentFiltersType,
    value: string,
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value || undefined }));
  };

  const documentTypeFilterOptions = React.useMemo(
    () =>
      getStaffDocumentTypeSelectEntries(draft.document_type).map((entry) => (
        <option key={entry.key} value={entry.value}>
          {entry.label}
        </option>
      )),
    [draft.document_type],
  );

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
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          {/* Search */}
          <SearchField
            className="md:col-span-2"
            value={draft.search}
            onChange={handleSearchChange}
            placeholder={
              showLocation
                ? "Search by name, service no, document name, notes..."
                : "Search by document name, notes..."
            }
          />

          {/* Document Type */}
          <div>
            <label className={LABEL_CLASS}>Document Type</label>
            <select
              value={draft.document_type || ""}
              onChange={(e) =>
                handleFilterChange("document_type", e.target.value)
              }
              className={INPUT_CLASS}
            >
              <option value="">All Types</option>
              {documentTypeFilterOptions}
            </select>
          </div>

          {/* Expiry range */}
          <div>
            <label className={LABEL_CLASS}>Expiry Date From</label>
            <input
              type="date"
              value={draft.expires_at_from || ""}
              onChange={(e) =>
                handleFilterChange("expires_at_from", e.target.value)
              }
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className={LABEL_CLASS}>Expiry Date To</label>
            <input
              type="date"
              value={draft.expires_at_to || ""}
              onChange={(e) =>
                handleFilterChange("expires_at_to", e.target.value)
              }
              className={INPUT_CLASS}
            />
          </div>
        </div>

        {/* Posted To (+ sub-filters) on its own line */}
        {showLocation && (
          <StaffDocumentLocationFilters
            value={postingValue}
            onChange={handlePostingChange}
          />
        )}

        <FilterActions
          showReset={hasActiveFilters}
          onReset={onClear}
          hasPendingChanges={hasPendingChanges}
        />
      </form>
    </div>
  );
}
