import { Filter } from "lucide-react";
import { SearchField } from "@/components/ui/SearchField";
import { FilterActions } from "@/components/ui/FilterActions";
import { useDraftFilters } from "@/hooks/useDraftFilters";
import { REQUEST_TYPES } from "@/lib/api/change-requests/types";

interface RequestsFilterProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  typeFilter: string;
  onTypeFilterChange: (type: string) => void;
  onClear: () => void;
}

interface RequestFilterValues {
  search?: string;
  type?: string;
}

export const RequestsFilter = ({
  searchQuery,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  onClear,
}: RequestsFilterProps) => {
  const applied: RequestFilterValues = {
    search: searchQuery || undefined,
    type: typeFilter || undefined,
  };
  const hasFilters = !!(searchQuery || typeFilter);

  // Edits stay in a draft until the user clicks Search
  const { draft, setDraft, submit, hasPendingChanges } = useDraftFilters(
    applied,
    (next) => {
      onSearchChange(next.search ?? "");
      onTypeFilterChange(next.type ?? "");
    },
  );

  return (
    <div className="p-4 bg-white border rounded-lg shadow-sm border-slate-200">
      <div className="flex items-center gap-2 mb-4">
        <Filter className="w-5 h-5 text-slate-600" />
        <h3 className="font-medium text-slate-900">Filters</h3>
        {hasFilters && (
          <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-ncos-green-100 text-ncos-green-800">
            {Object.values(applied).filter(Boolean).length} active
          </span>
        )}
      </div>

      <form onSubmit={submit}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <SearchField
            id="requests-search"
            className="md:col-span-2"
            value={draft.search}
            onChange={(value) =>
              setDraft((prev) => ({ ...prev, search: value || undefined }))
            }
            placeholder="Search requests..."
          />

          <div>
            <label
              htmlFor="requests-type"
              className="block mb-1 text-sm font-medium text-slate-700"
            >
              Type
            </label>
            <select
              id="requests-type"
              value={draft.type || ""}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  type: e.target.value || undefined,
                }))
              }
              className="w-full px-3 py-2 text-sm transition-colors bg-white border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500"
            >
              <option value="">All Types</option>
              {REQUEST_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
        </div>

        <FilterActions
          showReset={hasFilters}
          onReset={onClear}
          hasPendingChanges={hasPendingChanges}
        />
      </form>
    </div>
  );
};

export default RequestsFilter;
