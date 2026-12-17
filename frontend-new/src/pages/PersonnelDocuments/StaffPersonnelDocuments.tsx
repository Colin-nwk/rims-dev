import { useMemo, useState } from "react";
import { FileText, Plus, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { ListErrorState } from "@/components/ui/ListErrorState";
import {
  StaffDocumentBulkUploadModal,
  StaffDocumentDeleteModal,
  StaffDocumentFilters,
  StaffDocumentFormModalStaff,
  StaffDocumentStatusSummary,
  StaffDocumentViewModal,
  StaffDocumentsTableStaff,
} from "@/components/staff-documents";
import {
  type StaffDocument,
  type StaffDocumentFilters as StaffDocumentFiltersType,
  type StaffDocumentStatus,
  useStaffDocuments,
} from "@/lib/api/staff-documents";
import { useAuth } from "@/hooks/useAuthContext";
import { useStaffDocumentActions } from "@/hooks/useStaffDocumentActions";
import { isStaffUser } from "@/lib/api/auth/types";
import { formatNumberWithCommas } from "@/lib/utils";

const StaffPersonnelDocuments = () => {
  const { user } = useAuth();
  const staffUser = user && isStaffUser(user) ? user : null;
  const serviceNo = staffUser?.service_no || "";

  const [activeTab, setActiveTab] = useState<StaffDocumentStatus>("pending");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [filters, setFilters] = useState<StaffDocumentFiltersType>({});

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedDocument, setSelectedDocument] =
    useState<StaffDocument | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);

  const effectiveFilters = useMemo(
    () => ({
      ...filters,
      service_no: serviceNo,
      verification_status: activeTab,
    }),
    [filters, serviceNo, activeTab],
  );

  // One request returns the page and the tab counts. Wait for the service
  // number so the first request isn't an unscoped list.
  const { data, isLoading, isFetching, isError, error, refetch } =
    useStaffDocuments(
      { page, per_page: perPage, with_counts: 1 },
      effectiveFilters,
      { enabled: !!serviceNo },
    );

  const actions = useStaffDocumentActions();

  const handleFiltersChange = (newFilters: StaffDocumentFiltersType) => {
    setFilters(newFilters);
    setPage(1);
  };

  const handleClearFilters = () => {
    setFilters({});
    setPage(1);
  };

  const handleTabChange = (status: StaffDocumentStatus) => {
    setActiveTab(status);
    setPage(1);
  };

  const handleCreate = () => {
    setSelectedDocument(null);
    setIsEditMode(false);
    setIsFormModalOpen(true);
  };

  const handleEdit = (document: StaffDocument) => {
    setSelectedDocument(document);
    setIsEditMode(true);
    setIsFormModalOpen(true);
  };

  const handleView = (document: StaffDocument) => {
    setSelectedDocument(document);
    setIsViewModalOpen(true);
  };

  const handleDelete = (document: StaffDocument) => {
    setSelectedDocument(document);
    setIsDeleteModalOpen(true);
  };

  const closeFormModal = () => {
    setIsFormModalOpen(false);
    setSelectedDocument(null);
    setIsEditMode(false);
  };

  const handleConfirmDelete = async () => {
    if (!selectedDocument) return;
    if (await actions.removeDocument(selectedDocument)) {
      setIsDeleteModalOpen(false);
      setSelectedDocument(null);
    }
  };

  const documentsData = data?.data || [];
  const totalPages = data?.last_page || 1;
  const currentPage = data?.current_page || 1;
  // No counts after an error, so a failed load never reads as "0 documents"
  const statusCounts = isError ? undefined : data?.status_counts;
  // Disabled queries report isLoading=false; treat "no service number yet" as loading
  const isInitialLoading = isLoading || (!serviceNo && !data);

  if (!staffUser) {
    return (
      <div className="mx-auto max-w-7xl">
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-600">
            Please log in to view your personnel documents
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mx-auto max-w-7xl">
        <div className="mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
            <div>
              <h1 className="text-3xl font-bold text-slate-800">
                My Personnel Documents
              </h1>
              <p className="mt-1 text-slate-600">
                Upload and track your non-education personnel documents
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 items-center gap-3 w-full sm:w-max">
              <Button
                variant="outline"
                onClick={() => refetch()}
                disabled={isFetching || !serviceNo}
              >
                <RefreshCw
                  className={`w-4 h-4 mr-2 ${isFetching ? "animate-spin" : ""}`}
                />
                Refresh
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsBulkModalOpen(true)}
                disabled={!serviceNo}
              >
                <Upload className="w-4 h-4 mr-2" />
                Bulk Upload
              </Button>
              <Button onClick={handleCreate} disabled={!serviceNo}>
                <Plus className="w-4 h-4 mr-2" />
                Add Document
              </Button>
            </div>
          </div>

          <StaffDocumentStatusSummary
            counts={statusCounts}
            activeTab={activeTab}
            onTabChange={handleTabChange}
          />

          <div className="flex items-center justify-between gap-4 text-sm text-slate-600">
            <div>
              Total:{" "}
              <span className="font-semibold text-slate-900">
                {isError || data?.total === undefined
                  ? "—"
                  : formatNumberWithCommas(data.total)}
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
        </div>

        <div className="mb-6">
          <StaffDocumentFilters
            filters={filters}
            onFiltersChange={handleFiltersChange}
            onClear={handleClearFilters}
            showLocation={false}
          />
        </div>

        {isError ? (
          <div className="mb-4">
            <ListErrorState
              error={error}
              onRetry={() => refetch()}
              isRetrying={isFetching}
              subject="documents"
            />
          </div>
        ) : (
          <>
            {/* Table: dimmed while a new page or filter loads */}
            <div
              className={`mb-4 transition-opacity ${
                isFetching && !isLoading ? "opacity-60" : ""
              }`}
              aria-busy={isFetching}
            >
              <StaffDocumentsTableStaff
                data={documentsData}
                isLoading={isInitialLoading}
                onView={handleView}
                onDownload={actions.downloadFile}
                onEdit={handleEdit}
                onDelete={handleDelete}
                isDownloadPending={actions.isDownloadPending}
              />
            </div>

            {!isInitialLoading && totalPages > 1 && (
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setPage}
                isLoading={isFetching}
              />
            )}
          </>
        )}

        <StaffDocumentFormModalStaff
          key={isEditMode && selectedDocument ? selectedDocument.id : "new"}
          isOpen={isFormModalOpen}
          onClose={closeFormModal}
          onSubmit={actions.submitDocument}
          document={isEditMode ? selectedDocument : null}
          isLoading={actions.isSubmitting}
          serviceNo={serviceNo}
          onViewFile={actions.viewFile}
          isViewFilePending={
            !!selectedDocument && actions.isViewPending(selectedDocument.id)
          }
        />

        <StaffDocumentBulkUploadModal
          isOpen={isBulkModalOpen}
          onClose={() => setIsBulkModalOpen(false)}
          onSubmit={actions.submitBulk}
          isLoading={actions.isBulkSubmitting}
          serviceNo={serviceNo}
          isStaffMode
        />

        <StaffDocumentViewModal
          isOpen={isViewModalOpen}
          onClose={() => {
            setIsViewModalOpen(false);
            setSelectedDocument(null);
          }}
          document={selectedDocument}
          onViewFile={actions.viewFile}
          onDownloadFile={actions.downloadFile}
          isViewFilePending={
            !!selectedDocument && actions.isViewPending(selectedDocument.id)
          }
          isDownloadFilePending={
            !!selectedDocument &&
            actions.isDownloadPending(selectedDocument.id)
          }
        />

        <StaffDocumentDeleteModal
          isOpen={isDeleteModalOpen}
          onClose={() => {
            setIsDeleteModalOpen(false);
            setSelectedDocument(null);
          }}
          onConfirm={handleConfirmDelete}
          document={selectedDocument}
          isLoading={actions.isDeleting}
        />
      </div>
    </div>
  );
};

export default StaffPersonnelDocuments;
