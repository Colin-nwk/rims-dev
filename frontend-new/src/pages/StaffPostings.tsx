import { useCallback, useMemo, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { toast } from "react-toastify";
import type { SortingState, Updater } from "@tanstack/react-table";
import {
  StaffPostingCompleteModal,
  StaffPostingDeleteModal,
  StaffPostingFilters as Filters,
  StaffPostingFormModal,
  StaffPostingsTable,
} from "@/components/staff-postings";
import { Button } from "@/components/ui/button";
import { ListErrorState } from "@/components/ui/ListErrorState";
import { Pagination } from "@/components/ui/pagination";
import { getErrorMessage } from "@/lib/api/errors";
import {
  type CompleteStaffPostingDTO,
  type CreateStaffPostingDTO,
  type StaffPosting,
  type StaffPostingFilters,
  type StaffPostingSortField,
  type UpdateStaffPostingDTO,
  useCompleteStaffPosting,
  useCreateStaffPosting,
  useDeleteStaffPosting,
  useStaffPostings,
  useUpdateStaffPosting,
} from "@/lib/api/staff-postings";
import { formatNumberWithCommas } from "@/lib/utils";

export function StaffPostingsPage() {
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [filters, setFilters] = useState<StaffPostingFilters>({});
  // Server-side sort; column ids are API sort fields. Empty = API default (newest first).
  const [sorting, setSorting] = useState<SortingState>([]);
  const [selectedPosting, setSelectedPosting] = useState<StaffPosting | null>(
    null,
  );
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isCompleteModalOpen, setIsCompleteModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const sortParams = useMemo<Pick<StaffPostingFilters, "sort" | "sort_dir">>(
    () =>
      sorting[0]
        ? {
            sort: sorting[0].id as StaffPostingSortField,
            sort_dir: sorting[0].desc ? "desc" : "asc",
          }
        : {},
    [sorting],
  );

  const { data, isLoading, isFetching, isError, error, refetch } =
    useStaffPostings({ page, per_page: perPage }, { ...filters, ...sortParams });

  const createPosting = useCreateStaffPosting();
  const updatePosting = useUpdateStaffPosting();
  const completePosting = useCompleteStaffPosting();
  const deletePosting = useDeleteStaffPosting();

  const postings = data?.data ?? [];
  const totalPages = data?.last_page ?? 1;
  const totalPostings = data?.total ?? 0;

  function handleFiltersChange(nextFilters: StaffPostingFilters) {
    setFilters(nextFilters);
    setPage(1);
  }

  function handleClearFilters() {
    setFilters({});
    setPage(1);
  }

  function handlePageChange(nextPage: number) {
    setPage(nextPage);
  }

  const handleSortingChange = useCallback(
    (updater: Updater<SortingState>) => {
      setSorting((prev) =>
        typeof updater === "function" ? updater(prev) : updater,
      );
      setPage(1);
    },
    [],
  );

  function handleCreate() {
    setSelectedPosting(null);
    setIsFormModalOpen(true);
  }

  const handleEdit = useCallback((posting: StaffPosting) => {
    setSelectedPosting(posting);
    setIsFormModalOpen(true);
  }, []);

  const handleComplete = useCallback((posting: StaffPosting) => {
    setSelectedPosting(posting);
    setIsCompleteModalOpen(true);
  }, []);

  const handleDelete = useCallback((posting: StaffPosting) => {
    setSelectedPosting(posting);
    setIsDeleteModalOpen(true);
  }, []);

  function closeFormModal() {
    setIsFormModalOpen(false);
    setSelectedPosting(null);
  }

  function closeCompleteModal() {
    setIsCompleteModalOpen(false);
    setSelectedPosting(null);
  }

  /** Errors propagate to the modal, which shows them on the fields and toasts. */
  async function handleFormSubmit(
    formData: CreateStaffPostingDTO | UpdateStaffPostingDTO,
    postingId?: number,
  ) {
    if (postingId) {
      await updatePosting.mutateAsync({
        id: postingId,
        data: formData as UpdateStaffPostingDTO,
      });
      toast.success("Posting update submitted for approval");
    } else {
      await createPosting.mutateAsync(formData as CreateStaffPostingDTO);
      toast.success("Posting submitted for approval");
    }
    closeFormModal();
  }

  /** Errors propagate to the modal, which shows them on the fields and toasts. */
  async function handleCompleteSubmit(data: CompleteStaffPostingDTO) {
    if (!selectedPosting) return;
    await completePosting.mutateAsync({ id: selectedPosting.id, data });
    toast.success("Posting marked as completed");
    closeCompleteModal();
  }

  function handleConfirmDelete() {
    if (!selectedPosting) return;
    deletePosting.mutate(selectedPosting.id, {
      onSuccess: () => {
        toast.success("Posting deletion submitted for approval");
        setIsDeleteModalOpen(false);
        setSelectedPosting(null);
      },
      onError: (deleteError) => {
        toast.error(
          getErrorMessage(deleteError, "Failed to submit posting deletion"),
        );
      },
    });
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-800">Staff Postings</h1>
          <p className="mt-1 text-slate-600">
            Manage postings, completions, and staff movement history.
          </p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-max">
          <Button
            variant="outline"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
          <Button onClick={handleCreate}>
            <Plus className="mr-2 h-4 w-4" />
            Add Posting
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 text-sm text-slate-600">
        <div>
          Total:{" "}
          <span className="font-semibold text-slate-900">
            {formatNumberWithCommas(totalPostings as number)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="perPage" className="text-sm text-slate-600">
            Show:
          </label>
          <select
            id="perPage"
            value={perPage}
            onChange={(event) => {
              setPerPage(Number(event.target.value));
              setPage(1);
            }}
            className="bg-white px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 transition-colors"
          >
            <option value="5">5</option>
            <option value="10">10</option>
            <option value="25">25</option>
            <option value="50">50</option>
            <option value="100">100</option>
          </select>
          <span className="text-sm text-slate-600">per page</span>
        </div>
      </div>

      <Filters
        filters={filters}
        onFiltersChange={handleFiltersChange}
        onClear={handleClearFilters}
      />

      {isError ? (
        <ListErrorState
          error={error}
          onRetry={() => refetch()}
          isRetrying={isFetching}
          subject="postings"
        />
      ) : (
        <>
          {/* Table: dimmed while a new page/filter/sort loads over the previous data */}
          <div
            className={`transition-opacity ${
              isFetching && !isLoading ? "opacity-60" : ""
            }`}
            aria-busy={isFetching}
          >
            <StaffPostingsTable
              data={postings}
              isLoading={isLoading}
              onEdit={handleEdit}
              onComplete={handleComplete}
              onDelete={handleDelete}
              sorting={sorting}
              onSortingChange={handleSortingChange}
            />
          </div>

          {!isLoading && totalPages > 1 ? (
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              onPageChange={handlePageChange}
              isLoading={isFetching}
            />
          ) : null}
        </>
      )}

      {isFormModalOpen ? (
        <StaffPostingFormModal
          key={selectedPosting?.id ?? "new"}
          isOpen
          onClose={closeFormModal}
          onSubmit={handleFormSubmit}
          posting={selectedPosting}
          isLoading={createPosting.isPending || updatePosting.isPending}
        />
      ) : null}

      {isCompleteModalOpen && selectedPosting ? (
        <StaffPostingCompleteModal
          key={selectedPosting.id}
          isOpen
          onClose={closeCompleteModal}
          onSubmit={handleCompleteSubmit}
          posting={selectedPosting}
          isLoading={completePosting.isPending}
        />
      ) : null}

      <StaffPostingDeleteModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        posting={selectedPosting}
        onConfirm={handleConfirmDelete}
        isLoading={deletePosting.isPending}
      />
    </div>
  );
}

export default StaffPostingsPage;
