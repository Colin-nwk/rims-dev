import React, { useMemo } from "react";
import {
  useReactTable,
  getCoreRowModel,
  type ColumnDef,
  type OnChangeFn,
  type SortingState,
  flexRender,
} from "@tanstack/react-table";
import {
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Edit,
  MapPin,
  Trash2,
} from "lucide-react";
import { type StaffPosting } from "@/lib/api/staff-postings";
import { getPhotoThumbUrl } from "@/lib/api/apiClient";

interface StaffPostingsTableProps {
  data: StaffPosting[];
  isLoading?: boolean;
  onEdit?: (posting: StaffPosting) => void;
  onComplete?: (posting: StaffPosting) => void;
  onDelete?: (posting: StaffPosting) => void;
  /**
   * Server-side sorting. Sortable column ids are API sort fields
   * (StaffPostingSortField); the parent turns them into sort / sort_dir.
   */
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
}

const EMPTY_SORTING: SortingState = [];
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})/;

/** "YYYY-MM-DD" (optionally followed by a time) is read as a local calendar date, not UTC midnight. */
function formatDate(value?: string | null): string {
  if (!value) return "N/A";
  const match = DATE_ONLY.exec(value);
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export const StaffPostingsTable: React.FC<StaffPostingsTableProps> = ({
  data,
  isLoading = false,
  onEdit,
  onComplete,
  onDelete,
  sorting = EMPTY_SORTING,
  onSortingChange,
}) => {
  // No "use no memo" needed: the React Compiler already skips this component
  // because useReactTable is an incompatible library (react-hooks/incompatible-library).
  const columns = useMemo<ColumnDef<StaffPosting>[]>(
    () => [
      {
        // Sortable column ids are the API's sort fields
        id: "service_no",
        accessorKey: "service_no",
        header: "Service No",
        cell: ({ row }) => (
          <span className="font-mono font-medium text-slate-900">
            {row.original.service_no}
          </span>
        ),
      },
      {
        id: "full_name",
        header: "Full Name",
        enableSorting: false,
        accessorFn: (row) =>
          row.staff ? `${row.staff.surname} ${row.staff.first_name}` : "",
        cell: ({ row }) => {
          const staff = row.original.staff;
          if (!staff) {
            return (
              <span className="text-sm text-slate-500">Unknown staff</span>
            );
          }
          return (
            <div className="flex items-center gap-3">
              {staff.photo ? (
                <img
                  src={getPhotoThumbUrl(staff.photo, staff.updated_at, 64)}
                  alt={`${staff.first_name} ${staff.surname}`}
                  loading="lazy"
                  decoding="async"
                  className="object-cover w-10 h-10 border-2 rounded-full border-slate-200"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                    const fallback = e.currentTarget.nextElementSibling;
                    if (fallback)
                      (fallback as HTMLElement).style.display = "flex";
                  }}
                />
              ) : null}
              <div
                className={`flex items-center justify-center w-10 h-10 text-sm font-semibold text-white rounded-full bg-linear-to-br from-ncos-green-500 to-ncos-green-700 ${staff.photo ? "hidden" : ""}`}
              >
                {staff.first_name?.[0]}
                {staff.surname?.[0]}
              </div>
              <div>
                <div className="font-medium text-slate-900">
                  {staff.surname} {staff.first_name}
                </div>
                {staff.present_rank_name && (
                  <div className="text-xs text-slate-500">
                    {staff.present_rank_name}
                  </div>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: "station",
        header: "Station",
        enableSorting: false,
        accessorFn: (row) => row.station_name || "",
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-slate-400" />
            <div>
              <div className="text-sm font-medium text-slate-900">
                {row.original.station_name || "Unknown location"}
              </div>
              {row.original.station_location && (
                <div className="text-xs text-slate-500">
                  {row.original.station_location}
                </div>
              )}
            </div>
          </div>
        ),
      },
      {
        // Sorted by the API's start_date column
        id: "start_date",
        header: "Duration",
        accessorKey: "start_date",
        cell: ({ row }) => (
          <div>
            <div className="text-sm text-slate-900">
              {formatDate(row.original.start_date)}
            </div>
            <div className="text-xs text-slate-500">
              {row.original.end_date
                ? `Ends ${formatDate(row.original.end_date)}`
                : "No end date"}
            </div>
          </div>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => {
          const isActive = row.original.status === "active";
          return (
            <div className="flex items-center gap-1">
              {onComplete && (
                <button
                  onClick={() => onComplete(row.original)}
                  className={`p-1.5 rounded-lg transition-colors ${
                    isActive
                      ? "hover:bg-emerald-50 text-emerald-600"
                      : "text-slate-300 cursor-not-allowed"
                  }`}
                  title={
                    isActive ? "Mark as completed" : "Posting is not active"
                  }
                  disabled={!isActive}
                >
                  <CheckCircle className="w-4 h-4" />
                </button>
              )}
              {onEdit && (
                <button
                  onClick={() => onEdit(row.original)}
                  className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600 transition-colors"
                  title="Edit"
                >
                  <Edit className="w-4 h-4" />
                </button>
              )}
              {onDelete && (
                <button
                  onClick={() => onDelete(row.original)}
                  className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 transition-colors"
                  title="Delete"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [onComplete, onEdit, onDelete],
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    // Sorting happens on the server; rows arrive already ordered
    manualSorting: true,
    enableSorting: Boolean(onSortingChange),
    enableMultiSort: false,
    onSortingChange,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id.toString(),
  });

  if (isLoading) {
    return (
      <div className="overflow-hidden bg-white border rounded-lg shadow-sm border-slate-200">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b bg-slate-50 border-slate-200">
              <tr>
                {[...Array(5)].map((_, i) => (
                  <th key={i} className="px-4 py-3 text-left">
                    <div className="w-20 h-3 rounded bg-slate-300 animate-pulse" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...Array(8)].map((_, rowIndex) => (
                <tr
                  key={rowIndex}
                  className="animate-pulse"
                  style={{ animationDelay: `${rowIndex * 75}ms` }}
                >
                  <td className="px-4 py-4">
                    <div className="w-24 h-4 rounded bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-linear-to-br from-slate-200 to-slate-300 shrink-0" />
                      <div className="space-y-2">
                        <div className="w-32 h-4 rounded bg-slate-200" />
                        <div className="w-20 h-3 rounded bg-slate-100" />
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-4">
                    <div className="h-4 rounded w-28 bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-24 h-4 rounded bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-1.5">
                      <div className="rounded-lg w-7 h-7 bg-emerald-50" />
                      <div className="rounded-lg w-7 h-7 bg-amber-50" />
                      <div className="rounded-lg w-7 h-7 bg-red-50" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="p-12 text-center border rounded-lg border-slate-200">
        <div className="flex flex-col items-center gap-3">
          <div className="flex items-center justify-center w-16 h-16 rounded-full bg-slate-100">
            <MapPin className="w-8 h-8 text-slate-400" />
          </div>
          <div>
            <h3 className="mb-1 text-lg font-medium text-slate-900">
              No postings found
            </h3>
            <p className="text-sm text-slate-500">
              Try adjusting your filters or add a new posting
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden bg-white border rounded-lg shadow-sm border-slate-200">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="border-b bg-slate-50 border-slate-200">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th
                    key={header.id}
                    aria-sort={
                      header.column.getIsSorted() === "asc"
                        ? "ascending"
                        : header.column.getIsSorted() === "desc"
                          ? "descending"
                          : undefined
                    }
                    className="px-4 py-3 text-xs font-medium tracking-wider text-left uppercase text-slate-700 whitespace-nowrap"
                  >
                    {header.isPlaceholder ? null : (
                      <div
                        className={`flex items-center gap-2 ${
                          header.column.getCanSort()
                            ? "cursor-pointer select-none"
                            : ""
                        }`}
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                        {header.column.getCanSort() && (
                          <span className="text-slate-400">
                            {header.column.getIsSorted() === "asc" ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : header.column.getIsSorted() === "desc" ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronsUpDown className="w-4 h-4" />
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-slate-100">
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="transition-colors hover:bg-slate-50">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-4 py-3 whitespace-nowrap">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
