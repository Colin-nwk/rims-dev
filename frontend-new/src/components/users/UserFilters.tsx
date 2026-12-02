import React from "react";
import { Filter } from "lucide-react";
import { SearchField } from "@/components/ui/SearchField";
import { FilterActions } from "@/components/ui/FilterActions";
import { useDraftFilters } from "@/hooks/useDraftFilters";
import {
  type UserFilters as IUserFilters,
  USER_STATUS_OPTIONS,
} from "@/lib/api/users";

interface UserFiltersProps {
  filters: IUserFilters;
  onFiltersChange: (filters: IUserFilters) => void;
  onClear: () => void;
}

export const UserFilters: React.FC<UserFiltersProps> = ({
  filters,
  onFiltersChange,
  onClear,
}) => {
  // Edits stay in a draft until the user clicks Search
  const { draft, setDraft, submit, hasPendingChanges } = useDraftFilters(
    filters,
    onFiltersChange,
  );

  const hasActiveFilters = Object.values(filters).some(
    (val) => val !== undefined && val !== "",
  );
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
          <SearchField
            id="users-search"
            className="md:col-span-2"
            value={draft.search}
            onChange={(value) =>
              setDraft((prev) => ({ ...prev, search: value || undefined }))
            }
            placeholder="Search by name or email..."
          />

          <div>
            <label
              htmlFor="users-status"
              className="block mb-1 text-sm font-medium text-slate-700"
            >
              Status
            </label>
            <select
              id="users-status"
              value={draft.status || ""}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  status: (e.target.value ||
                    undefined) as IUserFilters["status"],
                }))
              }
              className="w-full px-3 py-2 text-sm transition-colors bg-white border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500"
            >
              <option value="">All Statuses</option>
              {USER_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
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
