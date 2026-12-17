import React from "react";
import {
  useReactTable,
  getCoreRowModel,
  type ColumnDef,
  type OnChangeFn,
  type SortingState,
  flexRender,
} from "@tanstack/react-table";
import {
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Eye,
  Edit,
  Trash2,
  GraduationCap,
} from "lucide-react";
import {
  type StaffEducation,
  getEducationTypeColor,
  formatDateRange,
} from "@/lib/api/staff-education";
import { getPhotoThumbUrl } from "@/lib/api/apiClient";
import { CertificateButton } from "./CertificateButton";

interface QualificationsTableProps {
  data: StaffEducation[];
  isLoading?: boolean;
  onView?: (education: StaffEducation) => void;
  onEdit?: (education: StaffEducation) => void;
  onDelete?: (education: StaffEducation) => void;
  /** Server-side sort; column ids are the API's sort_by values. */
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
}

const formatMonthYear = (value: string) =>
  new Date(value).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });

export const QualificationsTable: React.FC<QualificationsTableProps> = ({
  data,
  isLoading = false,
  onView,
  onEdit,
  onDelete,
  sorting,
  onSortingChange,
}) => {
  "use no memo"; // Disable React Compiler memoization - useReactTable returns unstable functions

  const columns: ColumnDef<StaffEducation>[] = [
    {
      accessorKey: "service_no",
      header: "Service No",
      cell: ({ row }) => (
        <span className="font-mono font-medium text-slate-900">
          {row.original.service_no}
        </span>
      ),
      enableSorting: false,
    },
    {
      id: "full_name",
      header: "Full Name",
      accessorFn: (row) =>
        row.staff ? `${row.staff.surname} ${row.staff.first_name}` : "",
      cell: ({ row }) => {
        const staff = row.original.staff;
        if (!staff) {
          return <span className="text-sm text-slate-500">N/A</span>;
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
                  if (fallback) (fallback as HTMLElement).style.display = "flex";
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
      enableSorting: false,
    },
    {
      id: "institution",
      header: "Institution / Course",
      accessorKey: "institution",
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <GraduationCap className="w-4 h-4 text-slate-400" />
          <div>
            <div className="text-sm font-medium text-slate-900">
              {row.original.institution}
            </div>
            {row.original.course && (
              <div className="text-xs text-slate-500">
                {row.original.course}
              </div>
            )}
          </div>
        </div>
      ),
    },
    {
      id: "type",
      header: "Type",
      accessorKey: "type",
      cell: ({ row }) => (
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getEducationTypeColor()}`}
        >
          {row.original.type}
        </span>
      ),
    },
    {
      // Sorting by duration sorts by start date on the server
      id: "start_date",
      header: "Duration",
      accessorKey: "start_date",
      cell: ({ row }) => (
        <div>
          <div className="text-sm text-slate-900">
            {formatDateRange(row.original.start_date, row.original.end_date)}
          </div>
          <div className="text-xs text-slate-500">
            {formatMonthYear(row.original.start_date)} -{" "}
            {row.original.end_date
              ? formatMonthYear(row.original.end_date)
              : "Present"}
          </div>
        </div>
      ),
    },
    {
      id: "certificate",
      header: "Certificate",
      accessorKey: "url",
      cell: ({ row }) =>
        row.original.url ? (
          <CertificateButton path={row.original.url} />
        ) : (
          <span className="text-xs italic text-slate-400">No document</span>
        ),
      enableSorting: false,
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          {onView && (
            <button
              onClick={() => onView(row.original)}
              className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600 transition-colors"
              title="View Details"
            >
              <Eye className="w-4 h-4" />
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
      ),
      enableSorting: false,
    },
  ];

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange,
    manualSorting: true,
    enableMultiSort: false,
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
                {[...Array(7)].map((_, i) => (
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
                    <div className="h-4 rounded w-44 bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-16 h-6 rounded-full bg-blue-100/70" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-28 h-4 rounded bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-16 h-6 rounded-lg bg-ncos-green-50" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-1.5">
                      <div className="rounded-lg w-7 h-7 bg-blue-50" />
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
            <GraduationCap className="w-8 h-8 text-slate-400" />
          </div>
          <div>
            <h3 className="mb-1 text-lg font-medium text-slate-900">
              No qualifications found
            </h3>
            <p className="text-sm text-slate-500">
              Try adjusting your filters or add a new qualification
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
