import { Pagination } from "@/components/ui/pagination";
import { getPhotoThumbUrl } from "@/lib/api/apiClient";
import type { StaffReportResponse, StaffReportRow } from "@/lib/api/staff-reports";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronsUpDown, ChevronUp, Eye, Inbox } from "lucide-react";

type Details = NonNullable<StaffReportResponse["data"]["details"]>;

type Props = {
  details?: Details;
  isLoading: boolean;
  isFetching: boolean;
  sortField: string;
  sortDirection: "asc" | "desc";
  perPage: number;
  onSort: (field: string) => void;
  onPageChange: (page: number) => void;
  onPerPageChange: (size: number) => void;
  onView: (row: StaffReportRow) => void;
};

export const PER_PAGE_OPTIONS = [10, 25, 50, 100] as const;

const thClass =
  "px-4 py-3 text-xs font-medium tracking-wider text-left uppercase text-slate-700 whitespace-nowrap";
const tdClass = "px-4 py-3 whitespace-nowrap";
/** Service number stays visible while the table scrolls sideways on small screens. */
const stickyClass = "sticky left-0 z-10 bg-inherit";

const statusBadge: Record<StaffReportRow["employment"]["account_status"], string> = {
  active: "bg-green-100 text-green-800",
  suspended: "bg-amber-100 text-amber-800",
  inactive: "bg-red-100 text-red-800",
};

const COLUMNS: Array<{ label: string; sortField?: string; className?: string }> = [
  { label: "Service no.", sortField: "service_no", className: stickyClass },
  { label: "Staff", sortField: "full_name" },
  { label: "Rank / level", sortField: "level" },
  { label: "Organization" },
  { label: "Location" },
  { label: "Last login", sortField: "last_login" },
  { label: "Status", sortField: "status" },
  { label: "Action", className: "text-right" },
];

function initials(row: StaffReportRow) {
  return [row.identity.surname, row.identity.first_name]
    .map((part) => part?.[0] ?? "")
    .join("")
    .toUpperCase();
}

function SkeletonRows() {
  return (
    <tbody className="divide-y divide-slate-100">
      {[...Array(8)].map((_, rowIndex) => (
        <tr key={rowIndex} className="animate-pulse" style={{ animationDelay: `${rowIndex * 75}ms` }}>
          <td className={tdClass}><div className="h-4 w-20 rounded bg-slate-200" /></td>
          <td className={tdClass}>
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 shrink-0 rounded-full bg-slate-200" />
              <div className="space-y-2">
                <div className="h-4 w-32 rounded bg-slate-200" />
                <div className="h-3 w-24 rounded bg-slate-100" />
              </div>
            </div>
          </td>
          <td className={tdClass}><div className="h-4 w-24 rounded bg-slate-200" /></td>
          <td className={tdClass}><div className="h-4 w-28 rounded bg-slate-200" /></td>
          <td className={tdClass}><div className="h-4 w-24 rounded bg-slate-200" /></td>
          <td className={tdClass}><div className="h-4 w-20 rounded bg-slate-200" /></td>
          <td className={tdClass}><div className="h-6 w-16 rounded-full bg-slate-100" /></td>
          <td className={tdClass}><div className="ml-auto h-7 w-14 rounded-lg bg-slate-100" /></td>
        </tr>
      ))}
    </tbody>
  );
}

export function StaffReportTable({
  details,
  isLoading,
  isFetching,
  sortField,
  sortDirection,
  perPage,
  onSort,
  onPageChange,
  onPerPageChange,
  onView,
}: Props) {
  const showSkeleton = isLoading || !details;

  if (!showSkeleton && details.rows.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-12 text-center">
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-slate-100">
          <Inbox className="h-8 w-8 text-slate-400" />
        </div>
        <h3 className="mb-1 text-lg font-medium text-slate-900">No staff matched these filters</h3>
        <p className="text-sm text-slate-500">Adjust or reset the report filters.</p>
      </div>
    );
  }

  const pagination = details?.pagination;

  return (
    <div
      className={cn("space-y-3 transition-opacity", isFetching && !showSkeleton && "opacity-60")}
      aria-busy={isFetching}
    >
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                {COLUMNS.map((column) => {
                  const active = column.sortField === sortField;
                  const ariaSort = !column.sortField
                    ? undefined
                    : active
                      ? sortDirection === "asc"
                        ? "ascending"
                        : "descending"
                      : "none";
                  return (
                    <th
                      key={column.label}
                      scope="col"
                      aria-sort={ariaSort}
                      className={cn(thClass, column.className, column.className === stickyClass && "bg-slate-50")}
                    >
                      {column.sortField ? (
                        <button
                          type="button"
                          onClick={() => onSort(column.sortField!)}
                          className="inline-flex items-center gap-2 uppercase tracking-wider hover:text-ncos-green-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ncos-green-500"
                        >
                          {column.label}
                          <span className="text-slate-400">
                            {!active ? (
                              <ChevronsUpDown className="h-4 w-4" />
                            ) : sortDirection === "asc" ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </span>
                        </button>
                      ) : (
                        column.label
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            {showSkeleton ? (
              <SkeletonRows />
            ) : (
              <tbody className="divide-y divide-slate-100 text-sm">
                {details.rows.map((row) => {
                  const status = row.employment.account_status;
                  const location = row.location.prison || row.location.state || row.location.station;
                  return (
                    <tr key={row.id} className="bg-white transition-colors hover:bg-slate-50">
                      <td className={cn(tdClass, stickyClass, "font-mono text-xs font-semibold text-slate-700")}>
                        {row.identity.service_no}
                      </td>
                      <td className={tdClass}>
                        <div className="flex items-center gap-3">
                          {row.identity.photo ? (
                            <img
                              src={getPhotoThumbUrl(row.identity.photo, undefined, 64)}
                              alt=""
                              loading="lazy"
                              className="h-9 w-9 shrink-0 rounded-full border-2 border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-ncos-green-500 to-ncos-green-700 text-xs font-semibold text-white">
                              {initials(row)}
                            </div>
                          )}
                          <div>
                            <p className="font-medium text-slate-900">{row.identity.full_name}</p>
                            <p className="text-xs text-slate-500">{row.identity.work_email || "No work email"}</p>
                          </div>
                        </div>
                      </td>
                      <td className={tdClass}>
                        <p className="text-slate-800">{row.employment.present_rank || "Unassigned"}</p>
                        <p className="text-xs text-slate-500">Level {row.employment.level ?? "—"}</p>
                      </td>
                      <td className={tdClass}>
                        <p className="text-slate-800">
                          {row.organization.directorate || row.organization.department || "Unassigned"}
                        </p>
                        <p className="text-xs text-slate-500">{row.organization.work_distribution || "—"}</p>
                      </td>
                      <td className={cn(tdClass, "text-slate-700")}>{location || "—"}</td>
                      <td className={cn(tdClass, "text-slate-700")}>
                        {row.account.last_login ? new Date(row.account.last_login).toLocaleDateString() : "Never"}
                      </td>
                      <td className={tdClass}>
                        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize", statusBadge[status])}>
                          {status}
                        </span>
                      </td>
                      <td className={cn(tdClass, "text-right")}>
                        <button
                          type="button"
                          onClick={() => onView(row)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ncos-green-700 hover:bg-ncos-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ncos-green-500"
                          aria-label={`View ${row.identity.full_name}`}
                        >
                          <Eye className="h-4 w-4" /> View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            )}
          </table>
        </div>
      </div>

      {pagination ? (
        <div className="flex flex-col gap-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <p className="whitespace-nowrap">
            Showing{" "}
            <span className="font-semibold text-slate-900">
              {(pagination.from ?? 0).toLocaleString()}–{(pagination.to ?? 0).toLocaleString()}
            </span>{" "}
            of <span className="font-semibold text-slate-900">{pagination.total.toLocaleString()}</span>
          </p>
          <div className="flex items-center gap-2">
            <label htmlFor="report-per-page" className="whitespace-nowrap">
              Show:
            </label>
            <select
              id="report-per-page"
              value={perPage}
              onChange={(event) => onPerPageChange(Number(event.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm transition-colors focus:border-ncos-green-500 focus:ring-2 focus:ring-ncos-green-500"
            >
              {PER_PAGE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <span className="whitespace-nowrap">per page</span>
          </div>
        </div>
      ) : null}

      {pagination && pagination.last_page > 1 ? (
        <Pagination
          currentPage={pagination.current_page}
          totalPages={pagination.last_page}
          onPageChange={onPageChange}
          isLoading={isFetching}
        />
      ) : null}
    </div>
  );
}
