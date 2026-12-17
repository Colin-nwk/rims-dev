import { useState } from "react";
import { Form, Formik, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { toast } from "react-toastify";
import { ChevronLeft, Loader2 } from "lucide-react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { DirtyReporter } from "@/components/ui/DirtyReporter";
import {
  type CreateStaffDocumentFormData,
  type StaffDocument,
  type UpdateStaffDocumentFormData,
  type UploadProgressCallback,
  createStaffDocumentSchema,
  getUpdateStaffDocumentSchema,
} from "@/lib/api/staff-documents";
import { type Staff } from "@/lib/api/staff";
import { getPhotoThumbUrl } from "@/lib/api/apiClient";
import { applyServerFieldErrors, getErrorMessage } from "@/lib/api/errors";
import { getChangedFields } from "@/lib/utils";
import { StaffPicker } from "./StaffPicker";
import { StaffDocumentFormFields } from "./StaffDocumentFormFields";
import { UploadProgressBar } from "./UploadProgressBar";
import { useFilePreview } from "./useFilePreview";

type FormValues = CreateStaffDocumentFormData | UpdateStaffDocumentFormData;

interface StaffDocumentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Resolves on success (the modal then closes); rejects with the API error. */
  onSubmit: (
    data: FormValues,
    documentId?: number,
    onProgress?: UploadProgressCallback,
  ) => Promise<void>;
  document?: StaffDocument | null;
  isLoading?: boolean;
  onViewFile?: (document: StaffDocument) => void;
  isViewFilePending?: boolean;
}

const DISCARD_PROMPT = "You have unsaved changes. Discard them?";

function formatDateForInput(dateString: string | null): string {
  if (!dateString) return "";
  return dateString.split("T")[0].split(" ")[0];
}

/**
 * Admin add/edit form. Render with `key={document?.id ?? "new"}` so switching
 * documents starts from a clean state.
 */
export function StaffDocumentFormModal({
  isOpen,
  onClose,
  onSubmit,
  document,
  isLoading = false,
  onViewFile,
  isViewFilePending = false,
}: StaffDocumentFormModalProps) {
  const isEditing = !!document;
  const [stage, setStage] = useState<"search" | "form">(
    isEditing ? "form" : "search",
  );
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);
  const [staffSearch, setStaffSearch] = useState("");
  const [isReplacingFile, setIsReplacingFile] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  // undefined: not uploading; null: uploading, size unknown
  const [uploadProgress, setUploadProgress] = useState<
    number | null | undefined
  >(undefined);
  const filePreview = useFilePreview();

  const initialValues: FormValues =
    isEditing && document
      ? {
          service_no: document.service_no,
          document_type: document.document_type,
          document_name: document.document_name,
          notes: document.notes || "",
          expires_at: formatDateForInput(document.expires_at),
          file: undefined,
        }
      : {
          service_no: selectedStaff?.service_no || "",
          document_type: "",
          document_name: "",
          notes: "",
          expires_at: "",
          file: undefined,
        };

  const validationSchema = isEditing
    ? toFormikValidationSchema(
        getUpdateStaffDocumentSchema(
          formatDateForInput(document?.expires_at ?? null),
        ),
      )
    : toFormikValidationSchema(createStaffDocumentSchema);

  function resetState() {
    setStage(isEditing ? "form" : "search");
    setSelectedStaff(null);
    setStaffSearch("");
    setIsReplacingFile(false);
    setIsDirty(false);
    setUploadProgress(undefined);
    filePreview.setFile(null);
  }

  function closeForm() {
    resetState();
    onClose();
  }

  /** X, backdrop, Escape and Cancel: confirm before throwing away edits. */
  function handleRequestClose() {
    if (isLoading) return;
    if (isDirty && !window.confirm(DISCARD_PROMPT)) return;
    closeForm();
  }

  function handleBackToSearch() {
    if (isDirty && !window.confirm(DISCARD_PROMPT)) return;
    setSelectedStaff(null);
    filePreview.setFile(null);
    setStage("search");
  }

  async function handleFormSubmit(
    values: FormValues,
    helpers: FormikHelpers<FormValues>,
  ) {
    let payload: FormValues = values;
    if (isEditing && document) {
      const changedFields = getChangedFields(
        values as Record<string, unknown>,
        initialValues as Record<string, unknown>,
        ["service_no"],
      );
      if (Object.keys(changedFields).length === 0) {
        closeForm();
        return;
      }
      payload = changedFields as FormValues;
    } else if (selectedStaff) {
      payload = { ...values, service_no: selectedStaff.service_no };
    }

    const hasFile = !!payload.file;
    setUploadProgress(hasFile ? 0 : undefined);
    try {
      await onSubmit(
        payload,
        document?.id,
        hasFile ? setUploadProgress : undefined,
      );
      closeForm();
    } catch (error) {
      applyServerFieldErrors(error, helpers);
      toast.error(
        getErrorMessage(
          error,
          isEditing
            ? "Failed to submit document update"
            : "Failed to submit document",
        ),
      );
    } finally {
      setUploadProgress(undefined);
    }
  }

  const staffForHeader = isEditing ? document?.staff : selectedStaff;
  const staffDisplayName = staffForHeader
    ? `${staffForHeader.surname} ${staffForHeader.first_name}`
    : "";

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleRequestClose}
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
      title={
        stage === "search"
          ? "Select Staff Member"
          : isEditing
            ? "Edit Document"
            : "Add Document"
      }
      description={
        stage === "search"
          ? "Search and select a staff member to upload a personnel document"
          : isEditing
            ? `Update document for ${staffDisplayName}`
            : `Uploading document for ${staffDisplayName}`
      }
      size="xl"
    >
      {stage === "search" && !isEditing ? (
        <StaffPicker
          search={staffSearch}
          onSearchChange={setStaffSearch}
          onSelect={(staff) => {
            setSelectedStaff(staff);
            setStage("form");
          }}
        />
      ) : (
        <Formik
          initialValues={initialValues}
          validationSchema={validationSchema}
          onSubmit={handleFormSubmit}
          enableReinitialize
        >
          {({ setFieldValue, dirty }) => (
            <Form className="space-y-6">
              <DirtyReporter dirty={dirty} onChange={setIsDirty} />

              {!isEditing && selectedStaff && (
                <button
                  type="button"
                  onClick={handleBackToSearch}
                  disabled={isLoading}
                  className="flex items-center gap-2 text-sm text-slate-600 hover:text-ncos-green-600 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Change staff member
                </button>
              )}

              {staffForHeader && (
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="flex items-center gap-3">
                    {staffForHeader.photo ? (
                      <img
                        src={getPhotoThumbUrl(
                          staffForHeader.photo,
                          staffForHeader.updated_at,
                          64,
                        )}
                        alt={staffDisplayName}
                        loading="lazy"
                        decoding="async"
                        className="w-12 h-12 rounded-full object-cover shrink-0"
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                          const fallback =
                            event.currentTarget.nextElementSibling;
                          if (fallback) {
                            (fallback as HTMLElement).style.display = "flex";
                          }
                        }}
                      />
                    ) : null}
                    <div
                      className={`w-12 h-12 rounded-full bg-ncos-green-100 text-ncos-green-700 flex items-center justify-center font-semibold shrink-0 ${staffForHeader.photo ? "hidden" : ""}`}
                    >
                      {staffForHeader.surname?.[0]}
                      {staffForHeader.first_name?.[0]}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-slate-900 wrap-break-word">
                        {staffDisplayName}
                      </p>
                      <p className="text-sm text-slate-500 break-all">
                        {staffForHeader.service_no}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <StaffDocumentFormFields
                document={document}
                initialDocumentType={initialValues.document_type}
                selectedFile={filePreview.file}
                previewUrl={filePreview.previewUrl}
                isReplacingFile={isReplacingFile}
                onStartReplaceFile={() => setIsReplacingFile(true)}
                onCancelReplaceFile={() => {
                  setFieldValue("file", undefined);
                  filePreview.setFile(null);
                  setIsReplacingFile(false);
                }}
                onFileSelected={(file) => {
                  setFieldValue("file", file);
                  filePreview.setFile(file);
                }}
                onRemoveFile={() => {
                  setFieldValue("file", undefined);
                  filePreview.setFile(null);
                  setIsReplacingFile(false);
                }}
                onViewFile={onViewFile}
                isViewFilePending={isViewFilePending}
                maxFileSizeLabel={isEditing ? "10MB" : "5MB"}
                disabled={isLoading}
              />

              {isLoading && uploadProgress !== undefined && (
                <UploadProgressBar progress={uploadProgress} />
              )}

              <ModalFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleRequestClose}
                  disabled={isLoading}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isLoading || (isEditing && !dirty)}
                >
                  {isLoading && (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  )}
                  {isEditing ? "Update" : "Add"} Document
                </Button>
              </ModalFooter>
            </Form>
          )}
        </Formik>
      )}
    </Modal>
  );
}
