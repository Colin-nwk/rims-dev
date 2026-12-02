import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { useSearchParams } from "react-router-dom";
import type { SortingState } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import {
  ApprovalsTable,
  ApprovalsFilters,
  RequestDetailModal,
  RejectModal,
  ApproveModal,
  BulkApproveModal,
  type DetailsState,
} from "@/components/approvals";
import {
  type BulkActionResult,
  type ChangeRequest,
  type ChangeRequestFilters,
  type ChangeRequestSortColumn,
  CHANGE_REQUEST_SORTABLE,
  useChangeRequests,
  useChangeRequestDetail,
  useApproveRequest,
  useRejectRequest,
  useBulkApprove,
  useBulkReject,
} from "@/lib/api/change-requests";
import { getErrorMessage, getErrorStatus } from "@/lib/api/errors";
import {
  RefreshCw,
  CheckCircle,
  ClipboardList,
  Trash2,
  AlertTriangle,
  X,
} from "lucide-react";
import { formatNumberWithCommas } from "@/lib/utils";

type TabType = "pending" | "history";
type PageFilters = Pick<ChangeRequestFilters, "status" | "type" | "search">;

const PER_PAGE_OPTIONS = [5, 10, 25, 50] as const;
const DEFAULT_PER_PAGE = 10;
const HISTORY_STATUSES = ["APPROVED", "REJECTED"];

/** A 400 or 404 on a decision means the request was already handled or removed. */
const isStaleRequestError = (error: unknown) => {
  const status = getErrorStatus(error);
  return status === 400 || status === 404;
};

type ModalState =
  | { kind: "none" }
  | { kind: "detail"; request: ChangeRequest }
  | { kind: "approve"; request: ChangeRequest }
  | { kind: "reject"; request: ChangeRequest }
  | { kind: "bulk-approve" }
  | { kind: "bulk-reject" };

const Approvals = () => {
  // The view (tab, filters, sort, page) lives in the URL so refresh, back and shared links keep it
  const [searchParams, setSearchParams] = useSearchParams();

  const statusParam = searchParams.get("status")?.toUpperCase() || undefined;
  const activeTab: TabType =
    searchParams.get("tab") === "history" ||
    (statusParam && HISTORY_STATUSES.includes(statusParam))
      ? "history"
      : "pending";

  const filters: PageFilters = useMemo(
    () => ({
      search: searchParams.get("search") || undefined,
      type: activeTab === "pending" ? searchParams.get("type") || undefined : undefined,
      status:
        activeTab === "history" && statusParam && HISTORY_STATUSES.includes(statusParam)
          ? statusParam
          : undefined,
    }),
    [searchParams, activeTab, statusParam],
  );

  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const perPageParam = Number(searchParams.get("per_page"));
  const perPage = (PER_PAGE_OPTIONS as readonly number[]).includes(perPageParam)
    ? perPageParam
    : DEFAULT_PER_PAGE;

  const sortParam = searchParams.get("sort") as ChangeRequestSortColumn | null;
  const sort =
    sortParam && (CHANGE_REQUEST_SORTABLE as readonly string[]).includes(sortParam)
      ? sortParam
      : undefined;
  const sortDir = searchParams.get("dir") === "asc" ? "asc" : "desc";
  const sorting: SortingState = useMemo(
    () => (sort ? [{ id: sort, desc: sortDir === "desc" }] : []),
    [sort, sortDir],
  );

  /** Update URL params; anything set to undefined/"" is removed. Page resets unless given. */
  const updateParams = useCallback(
    (changes: Record<string, string | number | undefined>, keepPage = false) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (!keepPage && !("page" in changes)) next.delete("page");
          Object.entries(changes).forEach(([key, value]) => {
            if (value === undefined || value === "" || (key === "page" && value === 1)) {
              next.delete(key);
            } else {
              next.set(key, String(value));
            }
          });
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const [selectedRows, setSelectedRows] = useState<number[]>([]);
  const [modal, setModal] = useState<ModalState>({ kind: "none" });
  const [bulkFailures, setBulkFailures] = useState<BulkActionResult["failed"]>([]);

  // Server-side status filter: the history tab must never receive pending rows
  const apiFilters = useMemo((): ChangeRequestFilters => {
    const base: ChangeRequestFilters = { ...filters };
    base.status =
      activeTab === "pending" ? "PENDING" : filters.status || HISTORY_STATUSES.join(",");
    return base;
  }, [activeTab, filters]);

  const { data, isLoading, isFetching, isError, error, refetch } = useChangeRequests(
    {
      page,
      per_page: perPage,
      summary: true,
      with_counts: true,
      ...(sort ? { sort, sort_dir: sortDir } : {}),
    },
    apiFilters,
  );

  const approveRequest = useApproveRequest();
  const rejectRequest = useRejectRequest();
  const bulkApprove = useBulkApprove();
  const bulkReject = useBulkReject();

  const rows = useMemo(() => data?.data ?? [], [data?.data]);
  const totalPages = data?.last_page || 1;
  const total = data?.total || 0;
  const pendingCount = data?.status_counts?.PENDING ?? 0;

  // If the last rows of the last page were just handled, step back to a page that exists
  useEffect(() => {
    if (data && page > data.last_page) {
      updateParams({ page: data.last_page }, true);
    }
  }, [data, page, updateParams]);

  // Selection only applies to the rows on screen
  const resetSelection = () => {
    setSelectedRows([]);
    setBulkFailures([]);
  };

  // Details are fetched on demand: list rows are slim
  const detailTarget =
    modal.kind === "detail" || modal.kind === "approve" || modal.kind === "reject"
      ? modal.request
      : null;
  const detail = useChangeRequestDetail(detailTarget, modal.kind === "detail" || modal.kind === "approve");
  const detailsState: DetailsState = {
    isLoading: detail.isLoading,
    error: detail.error ? getErrorMessage(detail.error, "Could not load the request details.") : null,
    onRetry: () => void detail.refetch(),
  };
  const modalRequest = detail.request ?? detailTarget;

  const closeModal = () => setModal({ kind: "none" });

  // Handlers
  const handleTabChange = (tab: TabType) => {
    resetSelection();
    // Filters belong to a tab; switching clears them
    setSearchParams(
      (current) => {
        const next = new URLSearchParams();
        if (tab === "history") next.set("tab", "history");
        const keepPerPage = current.get("per_page");
        if (keepPerPage) next.set("per_page", keepPerPage);
        return next;
      },
      { replace: true },
    );
  };

  const handleFiltersChange = (newFilters: ChangeRequestFilters) => {
    resetSelection();
    updateParams({
      search: newFilters.search,
      type: activeTab === "pending" ? newFilters.type : undefined,
      status: activeTab === "history" ? newFilters.status : undefined,
    });
  };

  const handleClearFilters = () => handleFiltersChange({});

  const handlePageChange = (newPage: number) => {
    resetSelection();
    updateParams({ page: newPage });
  };

  const handleSortingChange = (next: SortingState) => {
    resetSelection();
    const first = next[0];
    updateParams({
      sort: first?.id,
      dir: first ? (first.desc ? undefined : "asc") : undefined,
    });
  };

  const handleView = useCallback((request: ChangeRequest) => {
    setModal({ kind: "detail", request });
  }, []);
  const handleApprove = useCallback((request: ChangeRequest) => {
    setModal({ kind: "approve", request });
  }, []);
  const handleReject = useCallback((request: ChangeRequest) => {
    setModal({ kind: "reject", request });
  }, []);

  const dropFromSelection = (ids: number[]) =>
    setSelectedRows((current) => current.filter((id) => !ids.includes(id)));

  // Confirm approval
  const handleConfirmApprove = () => {
    if (modal.kind !== "approve") return;
    const { request } = modal;

    approveRequest.mutate(request.id, {
      onSuccess: () => {
        toast.success("Request approved successfully");
        dropFromSelection([request.id]);
        closeModal();
      },
      onError: (mutationError) => {
        toast.error(getErrorMessage(mutationError, "Failed to approve request"));
        // Already handled by someone else: nothing left to do here, the list refreshes
        if (isStaleRequestError(mutationError)) {
          dropFromSelection([request.id]);
          closeModal();
        }
      },
    });
  };

  // Confirm rejection. Resolves when done; rejects to keep the form open with the error shown.
  const handleConfirmReject = async (reason: string) => {
    if (modal.kind !== "reject") return;
    const { request } = modal;

    try {
      await rejectRequest.mutateAsync({ id: request.id, data: { reason } });
      toast.success("Request rejected successfully");
      dropFromSelection([request.id]);
      closeModal();
    } catch (mutationError) {
      if (isStaleRequestError(mutationError)) {
        toast.error(getErrorMessage(mutationError, "Failed to reject request"));
        dropFromSelection([request.id]);
        closeModal();
        return;
      }
      throw mutationError;
    }
  };

  /** Report a bulk result; failed requests stay selected with their reasons listed. */
  const reportBulkResult = (result: BulkActionResult, verb: "approved" | "rejected") => {
    if (result.succeeded.length > 0) {
      toast.success(
        `${result.succeeded.length} of ${result.total} requests ${verb} successfully`,
      );
    }
    if (result.failed.length > 0) {
      toast.warning(
        `${result.failed.length} request${result.failed.length === 1 ? "" : "s"} could not be ${verb}. See the details above the table.`,
      );
    }
    setBulkFailures(result.failed);
    setSelectedRows(result.failed.map((failure) => failure.id));
  };

  const handleConfirmBulkApprove = () => {
    if (selectedRows.length === 0) return;

    bulkApprove.mutate(selectedRows, {
      onSuccess: (result) => {
        reportBulkResult(result, "approved");
        closeModal();
      },
      onError: (mutationError) => {
        toast.error(getErrorMessage(mutationError, "Failed to bulk approve requests"));
      },
    });
  };

  const handleConfirmBulkReject = async (reason: string) => {
    if (selectedRows.length === 0) return;
    const result = await bulkReject.mutateAsync({ ids: selectedRows, reason });
    reportBulkResult(result, "rejected");
    closeModal();
  };

  const selectedRequests = useMemo(
    () => rows.filter((row) => selectedRows.includes(row.id)),
    [rows, selectedRows],
  );

  const busyIds = useMemo(() => {
    const ids: number[] = [];
    if (approveRequest.isPending && approveRequest.variables) ids.push(approveRequest.variables);
    if (rejectRequest.isPending && rejectRequest.variables) ids.push(rejectRequest.variables.id);
    if (bulkApprove.isPending && bulkApprove.variables) ids.push(...bulkApprove.variables);
    if (bulkReject.isPending && bulkReject.variables) ids.push(...bulkReject.variables.ids);
    return ids;
  }, [
    approveRequest.isPending,
    approveRequest.variables,
    rejectRequest.isPending,
    rejectRequest.variables,
    bulkApprove.isPending,
    bulkApprove.variables,
    bulkReject.isPending,
    bulkReject.variables,
  ]);

  const isBulkBusy = bulkApprove.isPending || bulkReject.isPending;
  const listErrorMessage = isError
    ? getErrorMessage(error, "The approval requests could not be loaded.")
    : null;

  return (
    <div>
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="mb-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-2">
            <div>
              <h1 className="text-3xl font-bold text-slate-800">
                Approval Center
              </h1>
              <p className="mt-1 text-slate-600">
                Review and process change requests
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                onClick={() => refetch()}
                disabled={isFetching}
              >
                <RefreshCw
                  className={`w-4 h-4 mr-2 ${isFetching ? "animate-spin" : ""}`}
                />
                Refresh
              </Button>
            </div>
          </div>

          {/* Stats bar */}
          <div className="flex items-center justify-between gap-4 text-sm text-slate-600">
            <div className="flex items-center gap-4">
              <div>
                Total:{" "}
                <span className="font-semibold text-slate-900">
                  {formatNumberWithCommas(total)}
                </span>
              </div>
            </div>

            {/* Per page selector */}
            <div className="flex items-center gap-2">
              <label htmlFor="perPage" className="text-sm text-slate-600">
                Show:
              </label>
              <select
                id="perPage"
                value={perPage}
                onChange={(e) => {
                  resetSelection();
                  updateParams({
                    per_page:
                      Number(e.target.value) === DEFAULT_PER_PAGE
                        ? undefined
                        : Number(e.target.value),
                  });
                }}
                className="bg-white px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 transition-colors"
              >
                {PER_PAGE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <span className="text-sm text-slate-600">per page</span>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="mb-6">
          <div
            role="tablist"
            className="flex gap-1 p-1 bg-white border rounded-lg shadow-sm border-slate-200"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "pending"}
              onClick={() => handleTabChange("pending")}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-all ${
                activeTab === "pending"
                  ? "bg-ncos-green-900 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              Pending Requests
              {pendingCount > 0 && (
                <span
                  className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                    activeTab === "pending"
                      ? "bg-white/20 text-white"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {formatNumberWithCommas(pendingCount)}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "history"}
              onClick={() => handleTabChange("history")}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-all ${
                activeTab === "history"
                  ? "bg-ncos-green-900 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              History
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mb-6">
          <ApprovalsFilters
            filters={filters}
            onFiltersChange={handleFiltersChange}
            onClear={handleClearFilters}
            activeTab={activeTab}
          />
        </div>

        {/* Bulk failures: which requests were skipped and why */}
        {bulkFailures.length > 0 && (
          <div
            role="alert"
            className="p-4 mb-4 border rounded-lg border-amber-200 bg-amber-50"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-5 h-5 mt-0.5 text-amber-500 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-amber-900">
                    {bulkFailures.length} request
                    {bulkFailures.length === 1 ? " was" : "s were"} not processed
                  </p>
                  <ul className="mt-1 space-y-0.5 text-sm text-amber-800">
                    {bulkFailures.slice(0, 10).map((failure) => (
                      <li key={failure.id}>
                        <span className="font-mono">#{failure.id}</span>:{" "}
                        {failure.message}
                      </li>
                    ))}
                    {bulkFailures.length > 10 && (
                      <li>…and {bulkFailures.length - 10} more</li>
                    )}
                  </ul>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBulkFailures([])}
                className="p-1 rounded text-amber-700 hover:bg-amber-100"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Bulk actions bar */}
        {selectedRows.length > 0 && activeTab === "pending" && (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 mb-4 border rounded-lg bg-ncos-green-50 border-ncos-green-200">
            <span className="text-sm font-medium text-ncos-green-900">
              {selectedRows.length} request(s) selected
            </span>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <Button
                variant="ghost"
                size="sm"
                onClick={resetSelection}
                disabled={isBulkBusy}
                className="flex-1 sm:flex-none"
              >
                Clear Selection
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModal({ kind: "bulk-reject" })}
                disabled={isBulkBusy}
                className="text-red-600 border-red-200 hover:bg-red-50 flex-1 sm:flex-none"
              >
                <Trash2 className="w-4 h-4 mr-1" />
                Reject Selected
              </Button>
              <Button
                size="sm"
                onClick={() => setModal({ kind: "bulk-approve" })}
                disabled={isBulkBusy}
                className="bg-emerald-600 hover:bg-emerald-700 flex-1 sm:flex-none"
              >
                <CheckCircle className="w-4 h-4 mr-1" />
                Approve Selected
              </Button>
            </div>
          </div>
        )}

        {/* A background refresh failed: keep the rows, say so */}
        {isError && rows.length > 0 && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 p-3 mb-4 text-sm border rounded-lg border-red-200 bg-red-50 text-red-700"
          >
            <span>{listErrorMessage} Showing the last loaded results.</span>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              Try again
            </Button>
          </div>
        )}

        {/* Table */}
        <div className="mb-4">
          <ApprovalsTable
            data={rows}
            isLoading={isLoading}
            isFetching={isFetching && !isLoading}
            errorMessage={listErrorMessage}
            onRetry={() => refetch()}
            onView={handleView}
            onApprove={handleApprove}
            onReject={handleReject}
            selectedRows={selectedRows}
            onSelectRows={setSelectedRows}
            sorting={sorting}
            onSortingChange={handleSortingChange}
            busyIds={busyIds}
            showActions={activeTab === "pending"}
          />
        </div>

        {/* Pagination */}
        {!isLoading && totalPages > 1 && (
          <Pagination
            currentPage={Math.min(page, totalPages)}
            totalPages={totalPages}
            onPageChange={handlePageChange}
            isLoading={isFetching}
          />
        )}

        {/* Request Detail Modal */}
        <RequestDetailModal
          isOpen={modal.kind === "detail"}
          onClose={closeModal}
          request={modal.kind === "detail" ? modalRequest : null}
          detailsState={detailsState}
        />

        {/* Approve Modal */}
        <ApproveModal
          isOpen={modal.kind === "approve"}
          onClose={closeModal}
          request={modal.kind === "approve" ? modalRequest : null}
          onConfirm={handleConfirmApprove}
          isLoading={approveRequest.isPending}
          detailsState={detailsState}
        />

        {/* Reject Modal */}
        <RejectModal
          isOpen={modal.kind === "reject"}
          onClose={closeModal}
          request={modal.kind === "reject" ? modal.request : null}
          onConfirm={handleConfirmReject}
          isLoading={rejectRequest.isPending}
        />

        {/* Bulk modals */}
        <BulkApproveModal
          isOpen={modal.kind === "bulk-approve"}
          onClose={closeModal}
          requests={selectedRequests}
          onConfirm={handleConfirmBulkApprove}
          isLoading={bulkApprove.isPending}
        />
        <RejectModal
          isOpen={modal.kind === "bulk-reject"}
          onClose={closeModal}
          bulkCount={modal.kind === "bulk-reject" ? selectedRows.length : 0}
          onConfirm={handleConfirmBulkReject}
          isLoading={bulkReject.isPending}
        />
      </div>
    </div>
  );
};

export default Approvals;
