import React, { useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type ColumnDef,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import {
  Calendar,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Download,
  Edit,
  Eye,
  FileText,
  Loader2,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  type StaffDocument,
  getStaffDocumentTypeLabel,
} from "@/lib/api/staff-documents";
import { getPhotoThumbUrl } from "@/lib/api/apiClient";

interface StaffDocumentsTableProps {
  data: StaffDocument[];
  isLoading?: boolean;
  onView?: (document: StaffDocument) => void;
  onDownload?: (document: StaffDocument) => void;
  onEdit?: (document: StaffDocument) => void;
  onDelete?: (document: StaffDocument) => void;
  onVerify?: (document: StaffDocument) => void;
  onReject?: (document: StaffDocument) => void;
  /** True while this document's download is in progress. */
  isDownloadPending?: (id: number) => boolean;
}

function formatDate(value?: string | null): string {
  if (!value) return "N/A";
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateTime(value?: string | null): string {
  if (!value) return "N/A";
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() < new Date().getTime();
}

export const StaffDocumentsTable: React.FC<StaffDocumentsTableProps> = ({
  data,
  isLoading = false,
  onView,
  onDownload,
  onEdit,
  onDelete,
  onVerify,
  onReject,
  isDownloadPending,
}) => {
  "use no memo"; // Disable React Compiler memoization - useReactTable returns unstable functions

  const [sorting, setSorting] = useState<SortingState>([]);

  const columns: ColumnDef<StaffDocument>[] = [
    {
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
    },
    {
      id: "document",
      header: "Document",
      accessorKey: "document_name",
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-slate-400" />
          <div>
            <div className="text-sm font-medium text-slate-900">
              {row.original.document_name}
            </div>
            <div className="text-xs text-slate-500">
              {getStaffDocumentTypeLabel(row.original.document_type)} •{" "}
              {formatFileSize(row.original.file_size)}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "expiry",
      header: "Expiry",
      accessorKey: "expires_at",
      cell: ({ row }) => (
        <div>
          <div className="text-sm text-slate-900">
            {row.original.expires_at
              ? formatDate(row.original.expires_at)
              : "No expiry"}
          </div>
          {row.original.expires_at && isExpired(row.original.expires_at) && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
              Expired
            </span>
          )}
        </div>
      ),
    },
    {
      id: "created",
      header: "Uploaded",
      accessorKey: "created_at",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Calendar className="w-3.5 h-3.5" />
          {formatDateTime(row.original.created_at)}
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const isPending = row.original.verification_status === "pending";
        return (
          <div className="flex items-center gap-1">
            {onView && (
              <button
                onClick={() => onView(row.original)}
                className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600 transition-colors"
                title="View details"
              >
                <Eye className="w-4 h-4" />
              </button>
            )}
            {onDownload && (
              <button
                onClick={() => onDownload(row.original)}
                disabled={isDownloadPending?.(row.original.id)}
                className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600 transition-colors disabled:opacity-60 disabled:cursor-wait"
                title="Download"
              >
                {isDownloadPending?.(row.original.id) ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
              </button>
            )}
            {onEdit && row.original.verification_status !== "rejected" && (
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
            {onVerify && isPending && (
              <button
                onClick={() => onVerify(row.original)}
                className="p-1.5 rounded-lg transition-colors text-emerald-600 hover:bg-emerald-50"
                title="Verify"
              >
                <CheckCircle className="w-4 h-4" />
              </button>
            )}
            {onReject && isPending && (
              <button
                onClick={() => onReject(row.original)}
                className="p-1.5 rounded-lg transition-colors text-amber-600 hover:bg-amber-50"
                title="Reject"
              >
                <XCircle className="w-4 h-4" />
              </button>
            )}
          </div>
        );
      },
      enableSorting: false,
    },
  ];

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
    },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (row) => row.id.toString(),
  });

  if (isLoading) {
    return (
      <div className="overflow-hidden bg-white border rounded-lg shadow-sm border-slate-200">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b bg-slate-50 border-slate-200">
              <tr>
                {[...Array(6)].map((_, i) => (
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
                    <div className="h-4 rounded w-36 bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-20 h-4 rounded bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="w-28 h-4 rounded bg-slate-200" />
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-1.5">
                      <div className="rounded-lg w-7 h-7 bg-blue-50" />
                      <div className="rounded-lg w-7 h-7 bg-indigo-50" />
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
            <FileText className="w-8 h-8 text-slate-400" />
          </div>
          <div>
            <h3 className="mb-1 text-lg font-medium text-slate-900">
              No documents found
            </h3>
            <p className="text-sm text-slate-500">
              Try adjusting your filters or upload a new document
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
