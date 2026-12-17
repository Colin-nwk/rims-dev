import React, { useMemo, useRef, useEffect } from "react";
import {
  useReactTable,
  getCoreRowModel,
  type ColumnDef,
  type OnChangeFn,
  type RowSelectionState,
  type SortingState,
  type Table,
  type Updater,
  flexRender,
} from "@tanstack/react-table";
import {
  type ChangeRequest,
  getModelName,
  getStatusColor,
  getTypeColor,
  getIdentifier,
} from "@/lib/api/change-requests";
import {
  AlertCircle,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Eye,
  CheckCircle,
  XCircle,
  Clock,
  User,
  FileText,
  RefreshCw,
} from "lucide-react";
import { Button } from "../ui/button";

// Separate component for the select all checkbox to properly use hooks
const SelectAllCheckbox: React.FC<{ table: Table<ChangeRequest> }> = ({
  table,
}) => {
  const checkboxRef = useRef<HTMLInputElement>(null);
  const isSome = table.getIsSomeRowsSelected();
  const isAll = table.getIsAllRowsSelected();

  useEffect(() => {
    if (checkboxRef.current) {
      checkboxRef.current.indeterminate = isSome && !isAll;
    }
  }, [isSome, isAll]);

  return (
    <input
      ref={checkboxRef}
      type="checkbox"
      aria-label="Select all pending requests on this page"
      checked={isAll}
      onChange={table.getToggleAllRowsSelectedHandler()}
      className="w-4 h-4 rounded border-slate-300 text-ncos-green-900 focus:ring-ncos-green-500"
    />
  );
};

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const formatDate = (dateString: string) => dateFormatter.format(new Date(dateString));

const getRequesterName = (request: ChangeRequest): string => {
  if (request.requested_by) {
    const requester = request.requested_by;
    if (requester.name) return requester.name;
    if (requester.surname && requester.first_name) {
      return `${requester.first_name} ${requester.surname}`;
    }
    if (requester.email) return requester.email;
  }
  return "Unknown";
};

interface ApprovalsTableProps {
  data: ChangeRequest[];
  isLoading?: boolean;
  /** A background refetch is running (rows stay visible, dimmed). */
  isFetching?: boolean;
  /** Message to show when the list failed to load and there are no rows to fall back on. */
  errorMessage?: string | null;
  onRetry?: () => void;
  onView?: (request: ChangeRequest) => void;
  onApprove?: (request: ChangeRequest) => void;
  onReject?: (request: ChangeRequest) => void;
  /** Selected request ids (controlled by the page). */
  selectedRows?: number[];
  onSelectRows?: (ids: number[]) => void;
  /** Server-side sort (controlled by the page). */
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState) => void;
  /** Requests with a decision in flight; their action buttons are disabled. */
  busyIds?: number[];
  showActions?: boolean;
}

export const ApprovalsTable: React.FC<ApprovalsTableProps> = ({
  data,
  isLoading = false,
  isFetching = false,
  errorMessage,
  onRetry,
  onView,
  onApprove,
  onReject,
  selectedRows = [],
  onSelectRows,
  sorting = [],
  onSortingChange,
  busyIds = [],
  showActions = true,
}) => {
  "use no memo";

  // Selection lives in the page so Clear Selection, page and tab changes, and bulk results untick rows
  const rowSelection = useMemo<RowSelectionState>(
    () => Object.fromEntries(selectedRows.map((id) => [String(id), true])),
    [selectedRows],
  );

  const handleRowSelectionChange: OnChangeFn<RowSelectionState> = (
    updater: Updater<RowSelectionState>,
  ) => {
    const next = typeof updater === "function" ? updater(rowSelection) : updater;
    onSelectRows?.(
      Object.entries(next)
        .filter(([, selected]) => selected)
        .map(([id]) => Number(id)),
    );
  };

  const handleSortingChange: OnChangeFn<SortingState> = (updater) => {
    onSortingChange?.(typeof updater === "function" ? updater(sorting) : updater);
  };

  const busyKey = busyIds.join(",");

  const columns = useMemo<ColumnDef<ChangeRequest>[]>(() => {
    const busy = new Set(busyKey ? busyKey.split(",").map(Number) : []);
    return [
      // Selection column
      {
        id: "select",
        header: ({ table }) => <SelectAllCheckbox table={table} />,
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={`Select request #${row.original.id}`}
            checked={row.getIsSelected()}
            disabled={!row.getCanSelect()}
            onChange={row.getToggleSelectedHandler()}
            className="w-4 h-4 rounded border-slate-300 text-ncos-green-900 focus:ring-ncos-green-500 disabled:opacity-40"
          />
        ),
        enableSorting: false,
      },
      {
        accessorKey: "type",
        header: "Type",
        cell: ({ row }) => (
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${getTypeColor(row.original.type)}`}
          >
            {row.original.type}
          </span>
        ),
      },
      {
        id: "model",
        header: "Model",
        enableSorting: false,
        cell: ({ row }) => {
          const modelName = getModelName(row.original.model_type);
          return (
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-slate-100">
                {modelName === "Staff" ? (
                  <User className="w-4 h-4 text-slate-600" />
                ) : (
                  <FileText className="w-4 h-4 text-slate-600" />
                )}
              </div>
              <span className="text-sm font-medium text-slate-700">
                {modelName}
              </span>
            </div>
          );
        },
      },
      {
        id: "service_no",
        header: "Service No / Email",
        cell: ({ row }) => {
          const identifier = getIdentifier(row.original);
          const isEmail = identifier.includes("@");
          return (
            <span
              className={`text-sm text-slate-900 ${isEmail ? "" : "font-mono"}`}
              title={identifier}
            >
              {identifier}
            </span>
          );
        },
      },
      {
        id: "requester",
        header: "Requested By",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex flex-col text-sm">
            <span className="text-slate-800 font-semibold">
              {getRequesterName(row.original)}
            </span>
            <span className="text-slate-600">
              {row.original.requested_by?.email}
            </span>
          </div>
        ),
      },
      {
        id: "preview",
        header: "Changes Preview",
        cell: ({ row }) => (
          <Button onClick={() => onView?.(row.original)} size="sm">
            <Eye className="w-4 h-4 mr-1.5" /> View Details
          </Button>
        ),
        enableSorting: false,
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${getStatusColor(row.original.status)}`}
          >
            {row.original.status}
          </span>
        ),
      },
      {
        accessorKey: "created_at",
        header: "Submitted",
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 text-slate-500 text-xs">
            <Clock className="w-3.5 h-3.5" />
            {formatDate(row.original.created_at)}
          </div>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => {
          const isPending = row.original.status === "PENDING";
          const isBusy = busy.has(row.original.id);
          return (
            <div className="flex items-center gap-1">
              {showActions && isPending && (
                <>
                  <button
                    type="button"
                    onClick={() => onApprove?.(row.original)}
                    disabled={isBusy}
                    className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Approve"
                    aria-label={`Approve request #${row.original.id}`}
                  >
                    <CheckCircle className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onReject?.(row.original)}
                    disabled={isBusy}
                    className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Reject"
                    aria-label={`Reject request #${row.original.id}`}
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          );
        },
        enableSorting: false,
      },
    ];
  }, [busyKey, onApprove, onReject, onView, showActions]);

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      rowSelection,
    },
    // Sorting is done by the server across all pages, not just the rows on screen
    manualSorting: true,
    enableSortingRemoval: true,
    enableRowSelection: (row) => row.original.status === "PENDING",
    onSortingChange: handleSortingChange,
    onRowSelectionChange: handleRowSelectionChange,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => String(row.id),
  });

  if (isLoading) {
    return (
      <div className="overflow-hidden bg-white border rounded-lg shadow-sm border-slate-200">
        <div className="overflow-x-auto">
          <table className="w-full">
            {/* Header skeleton */}
            <thead className="border-b bg-slate-50 border-slate-200">
              <tr>
                <th className="w-12 px-4 py-3">
                  <div className="w-4 h-4 rounded bg-slate-300 animate-pulse" />
                </th>
                <th className="px-4 py-3 text-left">
                  <div className="w-16 h-3 rounded bg-slate-300 animate-pulse" />
                </th>
                <th className="px-4 py-3 text-left">
                  <div className="w-16 h-3 rounded bg-slate-300 animate-pulse" />
                </th>
                <th className="px-4 py-3 text-left">
                  <div className="w-20 h-3 rounded bg-slate-300 animate-pulse" />
                </th>
                <th className="px-4 py-3 text-left">
                  <div className="w-24 h-3 rounded bg-slate-300 animate-pulse" />
                </th>
                <th className="px-4 py-3 text-left">
                  <div className="w-32 h-3 rounded bg-slate-300 animate-pulse" />
                </th>
                <th className="px-4 py-3 text-left">
                  <div className="w-16 h-3 rounded bg-slate-300 animate-pulse" />
                </th>
                <th className="px-4 py-3 text-left">
                  <div className="w-24 h-3 rounded bg-slate-300 animate-pulse" />
                </th>
                <th className="px-4 py-3 text-left">
                  <div className="w-20 h-3 rounded bg-slate-300 animate-pulse" />
                </th>
              </tr>
            </thead>
            {/* Body skeleton */}
            <tbody className="divide-y divide-slate-100">
              {[...Array(6)].map((_, rowIndex) => (
                <tr
                  key={rowIndex}
                  className="animate-pulse"
                  style={{ animationDelay: `${rowIndex * 75}ms` }}
                >
                  <td className="px-4 py-4">
                    <div className="w-4 h-4 rounded bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-16 h-6 rounded-full bg-blue-100/70" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-slate-200" />
                      <div className="w-12 h-4 rounded bg-slate-200" />
                    </div>
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-24 h-4 rounded bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-28 h-4 rounded bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-40 h-4 rounded bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div
                      className={`h-6 rounded-full w-16 ${rowIndex % 3 === 0 ? "bg-amber-100/70" : rowIndex % 3 === 1 ? "bg-emerald-100/70" : "bg-red-100/70"}`}
                    />
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-32 h-4 rounded bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-1.5">
                      <div className="rounded-lg w-7 h-7 bg-blue-50" />
                      <div className="rounded-lg w-7 h-7 bg-emerald-50" />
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

  if (errorMessage && data.length === 0) {
    return (
      <div
        role="alert"
        className="p-12 text-center bg-white border rounded-lg border-red-200"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="flex items-center justify-center w-16 h-16 rounded-full bg-red-50">
            <AlertCircle className="w-8 h-8 text-red-500" />
          </div>
          <div>
            <h3 className="mb-1 text-lg font-medium text-slate-900">
              Couldn't load requests
            </h3>
            <p className="text-sm text-slate-600">{errorMessage}</p>
          </div>
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="w-4 h-4 mr-1.5" />
              Try again
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="p-12 text-center border rounded-lg border-slate-200 bg-white">
        <div className="flex flex-col items-center gap-3">
          <div className="flex items-center justify-center w-16 h-16 rounded-full bg-slate-100">
            <FileText className="w-8 h-8 text-slate-400" />
          </div>
          <div>
            <h3 className="mb-1 text-lg font-medium text-slate-900">
              No requests found
            </h3>
            <p className="text-sm text-slate-500">
              There are no change requests matching your criteria
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden bg-white border rounded-lg shadow-sm border-slate-200 transition-opacity ${
        isFetching ? "opacity-60" : ""
      }`}
      aria-busy={isFetching}
    >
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
              <tr
                key={row.id}
                className={`transition-colors ${row.getIsSelected() ? "bg-ncos-green-50" : "hover:bg-slate-50"}`}
              >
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
