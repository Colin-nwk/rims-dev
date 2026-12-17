import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import {
  Download,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Upload,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { ListErrorState } from "@/components/ui/ListErrorState";
import {
  StaffDocumentBulkUploadModal,
  StaffDocumentDeleteModal,
  StaffDocumentFilters,
  StaffDocumentFormModal,
  StaffDocumentRejectModal,
  StaffDocumentStatusSummary,
  StaffDocumentVerifyModal,
  StaffDocumentViewModal,
  StaffDocumentsTable,
} from "@/components/staff-documents";
import {
  type StaffDocument,
  type StaffDocumentFilters as StaffDocumentFiltersType,
  type StaffDocumentStatus,
  useRejectStaffDocument,
  useStaffDocuments,
  useVerifyStaffDocument,
} from "@/lib/api/staff-documents";
import { getErrorMessage } from "@/lib/api/errors";
import { useStaffDocumentActions } from "@/hooks/useStaffDocumentActions";
import { formatNumberWithCommas } from "@/lib/utils";
import type { ColumnMapping } from "@/lib/helpers/excel-export";

/** The list endpoint's per_page cap. */
const EXPORT_PAGE_SIZE = 500;

const PersonnelDocuments = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const serviceNoFromUrl = searchParams.get("service_no");

  const [activeTab, setActiveTab] = useState<StaffDocumentStatus>("pending");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [filters, setFilters] = useState<StaffDocumentFiltersType>({});
  const [isExporting, setIsExporting] = useState(false);

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [selectedDocument, setSelectedDocument] =
    useState<StaffDocument | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);

  const baseFilters = useMemo(() => {
    if (serviceNoFromUrl) {
      return { ...filters, service_no: serviceNoFromUrl };
    }
    return filters;
  }, [filters, serviceNoFromUrl]);

  const effectiveFilters = useMemo(
    () => ({
      ...baseFilters,
      verification_status: activeTab,
    }),
    [baseFilters, activeTab],
  );

  // One request returns the page and the tab counts (status_counts)
  const { data, isLoading, isFetching, isError, error, refetch } =
    useStaffDocuments(
      { page, per_page: perPage, with_counts: 1 },
      effectiveFilters,
    );

  const actions = useStaffDocumentActions();
  const verifyDocument = useVerifyStaffDocument();
  const rejectDocument = useRejectStaffDocument();

  const handleFiltersChange = (newFilters: StaffDocumentFiltersType) => {
    if (newFilters.service_no !== serviceNoFromUrl) {
      if (newFilters.service_no) {
        setSearchParams({ service_no: newFilters.service_no });
      } else {
        setSearchParams({});
      }
    }

    const otherFilters = { ...newFilters };
    delete otherFilters.service_no;
    setFilters(otherFilters);
    setPage(1);
  };

  const handleClearFilters = () => {
    setFilters({});
    setPage(1);
    setSearchParams({});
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

  const handleVerify = (document: StaffDocument) => {
    setSelectedDocument(document);
    setIsVerifyModalOpen(true);
  };

  const handleReject = (document: StaffDocument) => {
    setSelectedDocument(document);
    setIsRejectModalOpen(true);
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

  const handleConfirmVerify = () => {
    if (!selectedDocument) return;

    verifyDocument.mutate(selectedDocument.id, {
      onSuccess: () => {
        toast.success("Document verified successfully");
        setIsVerifyModalOpen(false);
        setSelectedDocument(null);
      },
      onError: (mutationError) => {
        toast.error(getErrorMessage(mutationError, "Failed to verify document"));
      },
    });
  };

  /** Errors propagate to the reject modal, which keeps the typed reason. */
  const handleConfirmReject = async (reason: string) => {
    if (!selectedDocument) return;
    await rejectDocument.mutateAsync({
      id: selectedDocument.id,
      data: { reason },
    });
    toast.success("Document rejected successfully");
    setIsRejectModalOpen(false);
    setSelectedDocument(null);
  };

  const handleExport = async () => {
    setIsExporting(true);

    // Column mappings for better Excel headers
    const columnMappings: ColumnMapping[] = [
      { key: "staff.service_no", columnName: "Service Number" },
      { key: "staff.surname", columnName: "Surname" },
      { key: "staff.first_name", columnName: "First Name" },
      { key: "staff.present_rank_name", columnName: "Rank" },
      { key: "document_type", columnName: "Document Type" },
      { key: "document_name", columnName: "Document Name" },
      { key: "verification_status", columnName: "Status" },
      { key: "notes", columnName: "Notes" },
      { key: "expires_at", columnName: "Expires At" },
      { key: "created_at", columnName: "Uploaded At" },
    ];

    // Only include these specific columns in the export
    const includeColumns = columnMappings.map((mapping) => mapping.key);

    try {
      // Loaded on demand so exceljs isn't fetched until someone exports
      const { fetchAllDataAndExport } = await import(
        "@/lib/helpers/excel-export"
      );
      const result = await fetchAllDataAndExport(
        "/staff-documents",
        "Personnel_Documents",
        Object.fromEntries(
          Object.entries(effectiveFilters)
            .filter(([, value]) => value !== undefined && value !== "")
            .map(([key, value]) => [key, String(value)]),
        ),
        EXPORT_PAGE_SIZE,
        undefined,
        undefined,
        columnMappings,
        undefined,
        includeColumns,
      );

      if (result.status) {
        toast.success("Personnel documents exported successfully");
      } else {
        toast.error("Failed to export personnel documents");
      }
    } catch (exportError) {
      toast.error(
        getErrorMessage(exportError, "An error occurred while exporting"),
      );
    } finally {
      setIsExporting(false);
    }
  };

  const documentsData = data?.data || [];
  const totalPages = data?.last_page || 1;
  const currentPage = data?.current_page || 1;
  // No counts after an error, so a failed load never reads as "0 documents"
  const statusCounts = isError ? undefined : data?.status_counts;
  const activeTabCount = statusCounts?.[activeTab] ?? 0;

  return (
    <div>
      <div className="mx-auto max-w-7xl">
        <div className="mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
            <div>
              <h1 className="text-3xl font-bold text-slate-800">
                Personnel Documents
              </h1>
              <p className="mt-1 text-slate-600">
                Upload and verify staff documents (non-education records)
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 items-center gap-3 w-full sm:w-max">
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
                disabled={activeTabCount === 0 || isExporting}
              >
                {isExporting ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Download className="w-4 h-4 mr-2" />
                )}
                {isExporting ? "Exporting..." : "Export"}
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsBulkModalOpen(true)}
              >
                <Upload className="w-4 h-4 mr-2" />
                Bulk Upload
              </Button>
              <Button onClick={handleCreate}>
                <Plus className="w-4 h-4 mr-2" />
                Add Document
              </Button>
            </div>
          </div>

          {serviceNoFromUrl && (
            <div className="flex items-center gap-2 p-3 mb-4 rounded-lg bg-violet-50 border border-violet-200">
              <FileText className="w-5 h-5 text-violet-600" />
              <span className="text-sm text-violet-800">
                Showing documents for staff:{" "}
                <span className="font-semibold">{serviceNoFromUrl}</span>
              </span>
              <button
                onClick={handleClearFilters}
                className="ml-auto p-1 rounded-full hover:bg-violet-200 text-violet-600 transition-colors"
                title="Clear filter"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </div>
          )}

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
            filters={baseFilters}
            onFiltersChange={handleFiltersChange}
            onClear={handleClearFilters}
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
              <StaffDocumentsTable
                data={documentsData}
                isLoading={isLoading}
                onView={handleView}
                onDownload={actions.downloadFile}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onVerify={handleVerify}
                onReject={handleReject}
                isDownloadPending={actions.isDownloadPending}
              />
            </div>

            {!isLoading && totalPages > 1 && (
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setPage}
                isLoading={isFetching}
              />
            )}
          </>
        )}

        <StaffDocumentFormModal
          key={isEditMode && selectedDocument ? selectedDocument.id : "new"}
          isOpen={isFormModalOpen}
          onClose={closeFormModal}
          onSubmit={actions.submitDocument}
          document={isEditMode ? selectedDocument : null}
          isLoading={actions.isSubmitting}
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

        <StaffDocumentVerifyModal
          isOpen={isVerifyModalOpen}
          onClose={() => {
            setIsVerifyModalOpen(false);
            setSelectedDocument(null);
          }}
          document={selectedDocument}
          onConfirm={handleConfirmVerify}
          isLoading={verifyDocument.isPending}
        />

        <StaffDocumentRejectModal
          isOpen={isRejectModalOpen}
          onClose={() => {
            setIsRejectModalOpen(false);
            setSelectedDocument(null);
          }}
          document={selectedDocument}
          onConfirm={handleConfirmReject}
          isLoading={rejectDocument.isPending}
        />
      </div>
    </div>
  );
};

export default PersonnelDocuments;
