import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type ColumnDef,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import {
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Download,
  Edit,
  Eye,
  FileText,
  Loader2,
  Trash2,
} from "lucide-react";
import {
  type StaffDocument,
  getStaffDocumentStatusLabel,
  getStaffDocumentStatusStyle,
  getStaffDocumentTypeLabel,
} from "@/lib/api/staff-documents";

interface StaffDocumentsTableStaffProps {
  data: StaffDocument[];
  isLoading?: boolean;
  onView?: (document: StaffDocument) => void;
  onDownload?: (document: StaffDocument) => void;
  onEdit?: (document: StaffDocument) => void;
  onDelete?: (document: StaffDocument) => void;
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

function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() < new Date().getTime();
}

export function StaffDocumentsTableStaff({
  data,
  isLoading = false,
  onView,
  onDownload,
  onEdit,
  onDelete,
  isDownloadPending,
}: StaffDocumentsTableStaffProps) {
  const [sorting, setSorting] = useState<SortingState>([]);

  const columns = useMemo<ColumnDef<StaffDocument>[]>(
    () => [
      {
        id: "document",
        header: "Document",
        accessorKey: "document_name",
        cell: ({ row }) => (
          <div className="flex items-start gap-2">
            <FileText className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
            <div>
              <p className="font-medium text-slate-900">
                Name: {row.original.document_name}
              </p>
              <p className="text-sm text-slate-500 mt-0.5">
                Type: {getStaffDocumentTypeLabel(row.original.document_type)}
              </p>
            </div>
          </div>
        ),
        enableSorting: true,
        size: 260,
      },
      {
        id: "status",
        header: "Status",
        accessorKey: "verification_status",
        cell: ({ row }) => (
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${getStaffDocumentStatusStyle(
              row.original.verification_status,
            )}`}
          >
            {getStaffDocumentStatusLabel(row.original.verification_status)}
          </span>
        ),
        enableSorting: true,
        size: 120,
      },
      {
        id: "expiry",
        header: "Expiry",
        accessorKey: "expires_at",
        cell: ({ row }) => (
          <div className="text-sm">
            <p className="font-medium text-slate-900">
              {row.original.expires_at
                ? formatDate(row.original.expires_at)
                : "No expiry"}
            </p>
            {row.original.expires_at && isExpired(row.original.expires_at) && (
              <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
                Expired
              </span>
            )}
          </div>
        ),
        enableSorting: true,
        size: 120,
      },
      {
        id: "created",
        header: "Uploaded",
        accessorKey: "created_at",
        cell: ({ row }) => (
          <span className="text-xs text-slate-500">
            {formatDate(row.original.created_at)}
          </span>
        ),
        enableSorting: true,
        size: 140,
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
        size: 140,
      },
    ],
    [onView, onDownload, onEdit, onDelete, isDownloadPending],
  );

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
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <Loader2 className="w-8 h-8 text-ncos-green-600 animate-spin mx-auto mb-2" />
            <p className="text-slate-600">Loading your documents...</p>
          </div>
        </div>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex flex-col items-center justify-center h-64">
          <FileText className="w-12 h-12 text-slate-300 mb-3" />
          <p className="text-slate-900 font-medium mb-1">No documents found</p>
          <p className="text-slate-500 text-sm text-center">
            Upload your document to get started
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className="bg-slate-50 border-b border-slate-200"
              >
                {headerGroup.headers.map((header) => (
                  <th
                    key={header.id}
                    className="px-4 py-3.5 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider whitespace-nowrap"
                  >
                    {header.isPlaceholder ? null : (
                      <div
                        className={
                          header.column.getCanSort()
                            ? "flex items-center gap-2 cursor-pointer select-none hover:text-ncos-green-700"
                            : "flex items-center gap-2"
                        }
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                        {header.column.getCanSort() && (
                          <span className="flex flex-col">
                            {header.column.getIsSorted() === "asc" ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : header.column.getIsSorted() === "desc" ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronsUpDown className="w-4 h-4 text-slate-400" />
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
          <tbody className="bg-white divide-y divide-slate-200">
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50 transition-colors">
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className="px-4 py-4 text-sm whitespace-nowrap"
                  >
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
}
