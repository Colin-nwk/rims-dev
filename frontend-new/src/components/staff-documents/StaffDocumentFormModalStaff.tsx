import { useState } from "react";
import { Form, Formik, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { toast } from "react-toastify";
import { Loader2 } from "lucide-react";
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
import { applyServerFieldErrors, getErrorMessage } from "@/lib/api/errors";
import { getChangedFields } from "@/lib/utils";
import { StaffDocumentFormFields } from "./StaffDocumentFormFields";
import { UploadProgressBar } from "./UploadProgressBar";
import { useFilePreview } from "./useFilePreview";

type FormValues = CreateStaffDocumentFormData | UpdateStaffDocumentFormData;

interface StaffDocumentFormModalStaffProps {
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
  serviceNo: string;
  onViewFile?: (document: StaffDocument) => void;
  isViewFilePending?: boolean;
}

const DISCARD_PROMPT = "You have unsaved changes. Discard them?";

function formatDateForInput(dateString: string | null): string {
  if (!dateString) return "";
  return dateString.split("T")[0].split(" ")[0];
}

/**
 * Self-service add/edit form. Render with `key={document?.id ?? "new"}` so
 * switching documents starts from a clean state.
 */
export function StaffDocumentFormModalStaff({
  isOpen,
  onClose,
  onSubmit,
  document,
  isLoading = false,
  serviceNo,
  onViewFile,
  isViewFilePending = false,
}: StaffDocumentFormModalStaffProps) {
  const [isReplacingFile, setIsReplacingFile] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  // undefined: not uploading; null: uploading, size unknown
  const [uploadProgress, setUploadProgress] = useState<
    number | null | undefined
  >(undefined);
  const filePreview = useFilePreview();

  const isEditing = !!document;
  const title = isEditing ? "Edit Document" : "Add Document";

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
          service_no: serviceNo,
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

  function closeForm() {
    setIsReplacingFile(false);
    setIsDirty(false);
    setUploadProgress(undefined);
    filePreview.setFile(null);
    onClose();
  }

  /** X, backdrop, Escape and Cancel: confirm before throwing away edits. */
  function handleRequestClose() {
    if (isLoading) return;
    if (isDirty && !window.confirm(DISCARD_PROMPT)) return;
    closeForm();
  }

  async function handleFormSubmit(
    values: FormValues,
    helpers: FormikHelpers<FormValues>,
  ) {
    let payload: FormValues;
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
      payload = { ...changedFields, service_no: serviceNo } as FormValues;
    } else {
      payload = { ...values, service_no: serviceNo };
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

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleRequestClose}
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
      title={title}
      description={
        isEditing
          ? "Update your personnel document details"
          : "Upload a new personnel document"
      }
      size="xl"
    >
      <Formik
        initialValues={initialValues}
        validationSchema={validationSchema}
        onSubmit={handleFormSubmit}
        enableReinitialize
      >
        {({ setFieldValue, dirty }) => (
          <Form className="space-y-6">
            <DirtyReporter dirty={dirty} onChange={setIsDirty} />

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
              <Button type="submit" disabled={isLoading || !dirty}>
                {isLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {isEditing ? "Update" : "Add"} Document
              </Button>
            </ModalFooter>
          </Form>
        )}
      </Formik>
    </Modal>
  );
}
