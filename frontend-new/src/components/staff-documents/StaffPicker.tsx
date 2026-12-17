import { Loader2, Search } from "lucide-react";
import { type Staff, useStaffList } from "@/lib/api/staff";
import { getPhotoThumbUrl } from "@/lib/api/apiClient";
import { ListErrorState } from "@/components/ui/ListErrorState";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";

interface StaffPickerProps {
  /** Search text; owned by the modal so it survives "Change staff member". */
  search: string;
  onSearchChange: (value: string) => void;
  onSelect: (staff: Staff) => void;
}

/** Search-as-you-type staff list used before uploading documents for someone. */
export function StaffPicker({
  search,
  onSearchChange,
  onSelect,
}: StaffPickerProps) {
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const canSearch = debouncedSearch.length >= 2;

  const {
    data: staffData,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useStaffList(
    { page: 1, per_page: 10, search: debouncedSearch },
    {},
    { enabled: canSearch },
  );

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
        <input
          type="text"
          placeholder="Search by name or service number..."
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          className="w-full pl-10 pr-10 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500"
          autoFocus
        />
        {canSearch && isFetching && !isLoading && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ncos-green-600 animate-spin" />
        )}
      </div>

      <div className="max-h-96 overflow-y-auto">
        {!canSearch ? (
          <div className="text-center py-12 text-slate-500">
            <Search className="w-12 h-12 mx-auto mb-3 text-slate-300" />
            <p>Enter at least 2 characters to search</p>
          </div>
        ) : isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 text-ncos-green-600 animate-spin" />
          </div>
        ) : isError ? (
          <ListErrorState
            error={error}
            onRetry={() => refetch()}
            isRetrying={isFetching}
            subject="staff"
          />
        ) : staffData?.data && staffData.data.length > 0 ? (
          <div className="space-y-2">
            {staffData.data.map((staff) => (
              <button
                type="button"
                key={staff.service_no}
                onClick={() => onSelect(staff)}
                className="w-full p-4 border border-slate-200 rounded-lg hover:border-ncos-green-500 hover:bg-ncos-green-50 transition-colors text-left"
              >
                <div className="flex items-center gap-3">
                  {staff.photo ? (
                    <img
                      src={getPhotoThumbUrl(staff.photo, staff.updated_at, 64)}
                      alt={`${staff.surname} ${staff.first_name}`}
                      loading="lazy"
                      decoding="async"
                      className="w-12 h-12 rounded-full object-cover border-2 border-slate-200"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                        const fallback = e.currentTarget.nextElementSibling;
                        if (fallback)
                          (fallback as HTMLElement).style.display = "flex";
                      }}
                    />
                  ) : null}
                  <div
                    className={`w-12 h-12 rounded-full bg-ncos-green-100 text-ncos-green-700 flex items-center justify-center font-semibold border-2 border-ncos-green-200 ${staff.photo ? "hidden" : ""}`}
                  >
                    {staff.surname?.[0]}
                    {staff.first_name?.[0]}
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-slate-900">
                      {staff.surname} {staff.first_name}{" "}
                      {staff.other_names || ""}
                    </p>
                    <div className="flex items-center gap-2 text-sm text-slate-500">
                      <span>{staff.service_no}</span>
                      <span>•</span>
                      <span>{staff.present_rank_name}</span>
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="text-center py-12 text-slate-500">
            <Search className="w-12 h-12 mx-auto mb-3 text-slate-300" />
            <p>No staff found</p>
            <p className="text-sm mt-1">Try a different search term</p>
          </div>
        )}
      </div>
    </div>
  );
}
