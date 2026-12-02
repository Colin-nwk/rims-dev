import {
  FileCheck,
  FileX,
  GraduationCap,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useState } from "react";
import type { SortingState } from "@tanstack/react-table";
import { toast } from "react-toastify";

import {
  StaffQualificationsTable,
  StaffQualificationFormModal,
  QualificationViewModal,
  QualificationDeleteModal,
} from "@/components/qualifications";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { ListErrorState } from "@/components/ui/ListErrorState";
import { formatNumberWithCommas } from "@/lib/utils";
import { getErrorMessage } from "@/lib/api/errors";
import type { QualificationSubmitHandler } from "@/components/qualifications/qualificationForm";
import { useAuth } from "@/hooks/useAuthContext";
import { isStaffUser } from "@/lib/api/auth/types";

import {
  type CreateStaffEducationFormData,
  type StaffEducation,
  type UpdateStaffEducationFormData,
  STAFF_EDUCATION_SORTABLE,
  useCreateStaffEducation,
  useDeleteStaffEducation,
  useStaffEducation,
  useUpdateStaffEducation,
} from "@/lib/api/staff-education";

const StaffQualifications = () => {
  // Get current logged-in staff user
  const { user } = useAuth();
  const staffUser = user && isStaffUser(user) ? user : null;
  const serviceNo = staffUser?.service_no || "";

  // State management
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [sorting, setSorting] = useState<SortingState>([]);

  // Modal states
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedEducation, setSelectedEducation] =
    useState<StaffEducation | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);

  // API hooks - auto-filter by user's service_no
  // sort_by/sort_direction for the API, from the table's sort state (allowed columns only)
  const sort = sorting[0];
  const sortParams =
    sort && (STAFF_EDUCATION_SORTABLE as readonly string[]).includes(sort.id)
      ? {
          sort_by: sort.id,
          sort_direction: (sort.desc ? "desc" : "asc") as "asc" | "desc",
        }
      : {};

  const { data, isLoading, isFetching, isError, error, refetch } =
    useStaffEducation(
      {
        page,
        per_page: perPage,
      },
      { service_no: serviceNo, ...sortParams },
    );

  const createEducation = useCreateStaffEducation();
  const updateEducation = useUpdateStaffEducation();
  const deleteEducation = useDeleteStaffEducation();

  // Page handlers
  const handlePageChange = (newPage: number) => {
    setPage(newPage);
  };

  // Sorting is done by the server, so a new sort starts again at page 1
  const handleSortingChange = (
    updater: SortingState | ((old: SortingState) => SortingState),
  ) => {
    setSorting((old) => (typeof updater === "function" ? updater(old) : updater));
    setPage(1);
  };

  // Create handler
  const handleCreate = () => {
    setSelectedEducation(null);
    setIsEditMode(false);
    setIsFormModalOpen(true);
  };

  // View handler
  const handleView = (education: StaffEducation) => {
    setSelectedEducation(education);
    setIsViewModalOpen(true);
  };

  // Edit handler
  const handleEdit = (education: StaffEducation) => {
    setSelectedEducation(education);
    setIsEditMode(true);
    setIsFormModalOpen(true);
  };

  // Delete handler - opens confirmation modal
  const handleDelete = (education: StaffEducation) => {
    setSelectedEducation(education);
    setIsDeleteModalOpen(true);
  };

  // Form submission handler. Returns the mutation promise so the form can show
  // server errors (and stay open) when it rejects.
  const handleFormSubmit: QualificationSubmitHandler = async (
    formData,
    educationId,
    onUploadProgress,
  ) => {
    if (educationId) {
      await updateEducation.mutateAsync({
        id: educationId,
        data: formData as UpdateStaffEducationFormData,
        onUploadProgress,
      });
      toast.success("Qualification update submitted for approval");
    } else {
      await createEducation.mutateAsync({
        data: formData as CreateStaffEducationFormData,
        onUploadProgress,
      });
      toast.success("Qualification submitted for approval");
    }
    setIsFormModalOpen(false);
    setSelectedEducation(null);
    setIsEditMode(false);
  };

  // Confirm delete
  const handleConfirmDelete = () => {
    if (!selectedEducation) return;

    deleteEducation.mutate(selectedEducation.id, {
      onSuccess: () => {
        toast.success("Qualification deleted successfully");
        setIsDeleteModalOpen(false);
        setSelectedEducation(null);
        // Deleting the last row of a page would leave an empty page: step back one
        if (qualificationsData.length === 1 && page > 1) {
          setPage((p) => p - 1);
        }
      },
      onError: (error) => {
        toast.error(getErrorMessage(error, "Failed to delete qualification"));
      },
    });
  };

  // Modal close handlers
  const handleFormModalClose = () => {
    setIsFormModalOpen(false);
    setSelectedEducation(null);
    setIsEditMode(false);
  };

  const handleViewModalClose = () => {
    setIsViewModalOpen(false);
    setSelectedEducation(null);
  };

  const handleDeleteModalClose = () => {
    setIsDeleteModalOpen(false);
    setSelectedEducation(null);
  };

  // Pagination data
  const qualificationsData = data?.data || [];
  const totalPages = data?.last_page || 1;
  const currentPage = data?.current_page || 1;

  // Certificate stats from backend (for all records, not just current page).
  // A dash while there is no data (loading or failed) rather than a misleading 0.
  const statValue = (value: number | undefined) =>
    data ? formatNumberWithCommas(value ?? 0) : "—";
  const showError = isError && !data;

  // Show loading or error state if no user
  if (!staffUser) {
    return (
      <div className="mx-auto max-w-7xl">
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <GraduationCap className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-600">
            Please log in to view your qualifications
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
            <div>
              <h1 className="text-3xl font-bold text-slate-800">
                My Qualifications
              </h1>
              <p className="mt-1 text-slate-600">
                View and manage your education records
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
              <Button onClick={handleCreate}>
                <Plus className="w-4 h-4 mr-2" />
                Add Qualification
              </Button>
            </div>
          </div>

          {/* Stats cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-slate-100">
                <GraduationCap className="w-5 h-5 text-slate-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900">
                  {statValue(data?.total)}
                </p>
                <p className="text-xs text-slate-500">Total Records</p>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-emerald-100">
                <FileCheck className="w-5 h-5 text-emerald-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-emerald-600">
                  {statValue(data?.stats?.with_certificate)}
                </p>
                <p className="text-xs text-slate-500">With Certificate</p>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-amber-100">
                <FileX className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-amber-600">
                  {statValue(data?.stats?.without_certificate)}
                </p>
                <p className="text-xs text-slate-500">No Certificate</p>
              </div>
            </div>
          </div>

          {/* Stats bar */}
          <div className="flex items-center justify-between gap-4 text-sm text-slate-600">
            <div className="flex items-center gap-4">
              <div>
                Total:{" "}
                <span className="font-semibold text-slate-900">
                  {statValue(data?.total)}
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
                  setPerPage(Number(e.target.value));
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
        </div>

        {/* Table (dimmed while a new page/sort loads) */}
        {showError ? (
          <div className="mb-4">
            <ListErrorState
              error={error}
              onRetry={() => refetch()}
              isRetrying={isFetching}
              subject="qualifications"
            />
          </div>
        ) : (
          <div
            className={`mb-4 transition-opacity ${
              isFetching && !isLoading ? "opacity-60" : ""
            }`}
            aria-busy={isFetching}
          >
            <StaffQualificationsTable
              data={qualificationsData}
              isLoading={isLoading}
              onView={handleView}
              onEdit={handleEdit}
              onDelete={handleDelete}
              sorting={sorting}
              onSortingChange={handleSortingChange}
            />
          </div>
        )}

        {/* Pagination (stays visible while the next page loads) */}
        {!showError && data && totalPages > 1 && (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={handlePageChange}
            isLoading={isFetching}
          />
        )}

        {/* Qualification Form Modal (Create/Edit) */}
        <StaffQualificationFormModal
          isOpen={isFormModalOpen}
          onClose={handleFormModalClose}
          onSubmit={handleFormSubmit}
          education={isEditMode ? selectedEducation : null}
          isLoading={createEducation.isPending || updateEducation.isPending}
          serviceNo={serviceNo}
        />

        {/* Qualification View Modal */}
        <QualificationViewModal
          isOpen={isViewModalOpen}
          onClose={handleViewModalClose}
          education={selectedEducation}
        />

        {/* Delete Confirmation Modal */}
        <QualificationDeleteModal
          isOpen={isDeleteModalOpen}
          onClose={handleDeleteModalClose}
          onConfirm={handleConfirmDelete}
          education={selectedEducation}
          isLoading={deleteEducation.isPending}
        />
      </div>
    </div>
  );
};

export default StaffQualifications;
