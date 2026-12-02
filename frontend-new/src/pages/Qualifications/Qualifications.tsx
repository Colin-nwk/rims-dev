import {
  Download,
  FileCheck,
  FileX,
  GraduationCap,
  Loader2,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { useState } from "react";
import type { SortingState } from "@tanstack/react-table";
import { useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";

import {
  QualificationDeleteModal,
  QualificationFilters,
  QualificationFormModal,
  QualificationsTable,
  QualificationViewModal,
} from "@/components/qualifications";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { ListErrorState } from "@/components/ui/ListErrorState";
import { formatNumberWithCommas } from "@/lib/utils";
import { getErrorMessage } from "@/lib/api/errors";
import { useAuth } from "@/hooks/useAuthContext";
import { PERMISSIONS } from "@/lib/permissions";
import type { QualificationSubmitHandler } from "@/components/qualifications/qualificationForm";

import {
  type CreateStaffEducationFormData,
  type StaffEducationFilters as IStaffEducationFilters,
  type StaffEducation,
  type UpdateStaffEducationFormData,
  STAFF_EDUCATION_MAX_PER_PAGE,
  STAFF_EDUCATION_SORTABLE,
  useCreateStaffEducation,
  useDeleteStaffEducation,
  useStaffEducation,
  useUpdateStaffEducation,
} from "@/lib/api/staff-education";
import type { ColumnMapping } from "@/lib/helpers/excel-export";

/** sort_by/sort_direction for the API, from the table's sort state (allowed columns only). */
const toSortParams = (
  sorting: SortingState,
): Pick<IStaffEducationFilters, "sort_by" | "sort_direction"> => {
  const sort = sorting[0];
  if (
    !sort ||
    !(STAFF_EDUCATION_SORTABLE as readonly string[]).includes(sort.id)
  ) {
    return {};
  }
  return { sort_by: sort.id, sort_direction: sort.desc ? "desc" : "asc" };
};

const Qualifications = () => {
  // URL search params for filtering by service_no from Staff Directory
  const [searchParams, setSearchParams] = useSearchParams();
  const serviceNoFromUrl = searchParams.get("service_no");

  const { hasPermission } = useAuth();
  const canCreate = hasPermission(PERMISSIONS.STAFF_EDUCATION_CREATE);
  const canEdit = hasPermission(PERMISSIONS.STAFF_EDUCATION_EDIT);
  const canDelete = hasPermission(PERMISSIONS.STAFF_EDUCATION_DELETE);

  // State management
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [filters, setFilters] = useState<IStaffEducationFilters>({});
  const [sorting, setSorting] = useState<SortingState>([]);
  const [isExporting, setIsExporting] = useState(false);

  // A different staff member in the URL (e.g. from the Staff Directory) starts at page 1
  const [trackedServiceNo, setTrackedServiceNo] = useState(serviceNoFromUrl);
  if (trackedServiceNo !== serviceNoFromUrl) {
    setTrackedServiceNo(serviceNoFromUrl);
    setPage(1);
  }

  // Combine URL service_no param with other filters for API call
  const effectiveFilters: IStaffEducationFilters = serviceNoFromUrl
    ? { ...filters, service_no: serviceNoFromUrl }
    : filters;

  // Modal states
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedEducation, setSelectedEducation] =
    useState<StaffEducation | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);

  // API hooks - use effectiveFilters to include URL service_no param
  const { data, isLoading, isFetching, isError, error, refetch } =
    useStaffEducation(
      {
        page,
        per_page: perPage,
      },
      { ...effectiveFilters, ...toSortParams(sorting) },
    );

  const createEducation = useCreateStaffEducation();
  const updateEducation = useUpdateStaffEducation();
  const deleteEducation = useDeleteStaffEducation();

  // Filter handlers
  const handleFiltersChange = (newFilters: IStaffEducationFilters) => {
    // If service_no changed, update the URL params
    if (newFilters.service_no !== serviceNoFromUrl) {
      if (newFilters.service_no) {
        setSearchParams({ service_no: newFilters.service_no });
      } else {
        setSearchParams({});
      }
    }

    // Store other filters in state (excluding service_no which is managed via URL)
    const otherFilters = { ...newFilters };
    delete otherFilters.service_no;
    setFilters(otherFilters);
    setPage(1);
  };

  const handleClearFilters = () => {
    setFilters({});
    setPage(1);
    // Clear URL params
    setSearchParams({});
  };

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

  // Export handler
  const handleExport = async () => {
    setIsExporting(true);

    // Column mappings for better Excel headers
    const columnMappings: ColumnMapping[] = [
      { key: "staff.service_no", columnName: "Service Number" },
      { key: "staff.surname", columnName: "Surname" },
      { key: "staff.first_name", columnName: "First Name" },
      { key: "staff.present_rank_name", columnName: "Rank" },
      { key: "institution", columnName: "Institution" },
      { key: "course", columnName: "Course" },
      { key: "type", columnName: "Type" },
      { key: "start_date", columnName: "Start Date" },
      { key: "end_date", columnName: "End Date" },
      { key: "created_at", columnName: "Created At" },
    ];

    // Only include these specific columns in the export
    const includeColumns = [
      "staff.service_no",
      "staff.surname",
      "staff.first_name",
      "staff.present_rank_name",
      "institution",
      "course",
      "type",
      "start_date",
      "end_date",
      "created_at",
    ];

    try {
      // Loaded on demand: the Excel library is only needed when exporting
      const { fetchAllDataAndExport } = await import(
        "@/lib/helpers/excel-export"
      );
      const result = await fetchAllDataAndExport(
        "/staff-education",
        "Staff_Qualifications",
        Object.fromEntries(
          Object.entries(effectiveFilters)
            .filter(([, value]) => value !== undefined && value !== "")
            .map(([key, value]) => [key, String(value)]),
        ),
        STAFF_EDUCATION_MAX_PER_PAGE, // the server caps per_page at 500
        undefined,
        undefined,
        columnMappings,
        undefined,
        includeColumns,
      );

      if (result.status) {
        toast.success("Qualifications exported successfully");
      } else {
        toast.error("Failed to export qualifications");
      }
    } catch (error) {
      toast.error(
        getErrorMessage(error, "An error occurred while exporting qualifications"),
      );
    } finally {
      setIsExporting(false);
    }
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
  const total = data?.total || 0;

  // Certificate stats from backend (for all records, not just current page).
  // A dash while there is no data (loading or failed) rather than a misleading 0.
  const statValue = (value: number | undefined) =>
    data ? formatNumberWithCommas(value ?? 0) : "—";
  const showError = isError && !data;

  return (
    <div>
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
            <div>
              <h1 className="text-3xl font-bold text-slate-800">
                Qualifications
              </h1>
              <p className="mt-1 text-slate-600">
                Manage staff education records and qualifications
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 items-center gap-3 w-full sm:w-max">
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
              <Button
                variant="outline"
                onClick={handleExport}
                disabled={isExporting || !data || total === 0}
              >
                {isExporting ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Download className="w-4 h-4 mr-2" />
                )}
                {isExporting ? "Exporting..." : "Export"}
              </Button>
              {canCreate && (
                <Button onClick={handleCreate}>
                  <Plus className="w-4 h-4 mr-2" />
                  Add Qualification
                </Button>
              )}
            </div>
          </div>

          {/* Staff filter indicator */}
          {serviceNoFromUrl && (
            <div className="flex items-center gap-2 p-3 mb-4 rounded-lg bg-violet-50 border border-violet-200">
              <GraduationCap className="w-5 h-5 text-violet-600" />
              <span className="text-sm text-violet-800">
                Showing qualifications for staff:{" "}
                <span className="font-semibold">{serviceNoFromUrl}</span>
              </span>
              <button
                onClick={handleClearFilters}
                className="ml-auto p-1 rounded-full hover:bg-violet-200 text-violet-600 transition-colors"
                title="Clear filter"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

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

        {/* Filters */}
        <div className="mb-6">
          <QualificationFilters
            filters={effectiveFilters}
            onFiltersChange={handleFiltersChange}
            onClear={handleClearFilters}
          />
        </div>

        {/* Table (dimmed while a new page/filter/sort loads) */}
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
            <QualificationsTable
              data={qualificationsData}
              isLoading={isLoading}
              onView={handleView}
              onEdit={canEdit ? handleEdit : undefined}
              onDelete={canDelete ? handleDelete : undefined}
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
        <QualificationFormModal
          isOpen={isFormModalOpen}
          onClose={handleFormModalClose}
          onSubmit={handleFormSubmit}
          education={isEditMode ? selectedEducation : null}
          isLoading={createEducation.isPending || updateEducation.isPending}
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

export default Qualifications;
