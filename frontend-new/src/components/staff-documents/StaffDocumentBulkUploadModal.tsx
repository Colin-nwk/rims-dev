import { useState } from "react";
import { Field, FieldArray, Form, Formik, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { toast } from "react-toastify";
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  FileText,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { DirtyReporter } from "@/components/ui/DirtyReporter";
import {
  type BulkStaffDocumentFormItem,
  type BulkStaffDocumentResult,
  type CreateBulkStaffDocumentsDTO,
  type UploadProgressCallback,
  bulkStaffDocumentSchema,
  getStaffDocumentTypeSelectEntries,
} from "@/lib/api/staff-documents";
import { type Staff } from "@/lib/api/staff";
import { applyServerFieldErrors, getErrorMessage } from "@/lib/api/errors";
import { StaffPicker } from "./StaffPicker";
import { UploadProgressBar } from "./UploadProgressBar";

interface StaffDocumentBulkUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  /**
   * Resolves with the server result; rows listed in `errors` failed and stay
   * in the form. Rejects with the API error when nothing was submitted.
   */
  onSubmit: (
    data: CreateBulkStaffDocumentsDTO,
    onProgress?: UploadProgressCallback,
  ) => Promise<BulkStaffDocumentResult>;
  isLoading?: boolean;
  serviceNo?: string;
  isStaffMode?: boolean;
}

/** A form row, plus the server's message when this row failed to upload. */
type BulkFormRow = BulkStaffDocumentFormItem & { upload_error?: string };

interface BulkUploadFormValues {
  service_no: string;
  documents: BulkFormRow[];
}

const DISCARD_PROMPT = "You have unsaved changes. Discard them?";

const INPUT_CLASS =
  "w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

const emptyDocument: BulkFormRow = {
  document_type: "",
  document_name: "",
  notes: "",
  expires_at: "",
  file: undefined,
};

const validationSchema = toFormikValidationSchema(bulkStaffDocumentSchema);

export function StaffDocumentBulkUploadModal({
  isOpen,
  onClose,
  onSubmit,
  isLoading = false,
  serviceNo,
  isStaffMode = false,
}: StaffDocumentBulkUploadModalProps) {
  const [stage, setStage] = useState<"search" | "form">(
    isStaffMode ? "form" : "search",
  );
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);
  const [staffSearch, setStaffSearch] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  // undefined: not uploading; null: uploading, size unknown
  const [uploadProgress, setUploadProgress] = useState<
    number | null | undefined
  >(undefined);

  const initialValues: BulkUploadFormValues = {
    service_no: serviceNo || selectedStaff?.service_no || "",
    documents: [emptyDocument],
  };

  function handleBackToSearch() {
    if (isDirty && !window.confirm(DISCARD_PROMPT)) return;
    setSelectedStaff(null);
    setStage("search");
  }

  function closeForm() {
    setStage(isStaffMode ? "form" : "search");
    setSelectedStaff(null);
    setStaffSearch("");
    setIsDirty(false);
    setUploadProgress(undefined);
    onClose();
  }

  /** X, backdrop, Escape and Cancel: confirm before throwing away edits. */
  function handleRequestClose() {
    if (isLoading) return;
    if (isDirty && !window.confirm(DISCARD_PROMPT)) return;
    closeForm();
  }

  async function handleSubmit(
    values: BulkUploadFormValues,
    helpers: FormikHelpers<BulkUploadFormValues>,
  ) {
    const resolvedServiceNo = serviceNo || selectedStaff?.service_no || "";
    setUploadProgress(0);
    try {
      const result = await onSubmit(
        {
          service_no: resolvedServiceNo,
          documents: values.documents.map((doc) => ({
            document_type:
              doc.document_type as CreateBulkStaffDocumentsDTO["documents"][number]["document_type"],
            document_name: doc.document_name,
            notes: doc.notes || undefined,
            expires_at: doc.expires_at || undefined,
            file: doc.file as File,
          })),
        },
        setUploadProgress,
      );

      if (result.errors.length === 0) {
        closeForm();
        return;
      }

      // Keep only the rows that failed; the server's index is the submit order.
      const failedRows: BulkFormRow[] = result.errors
        .filter((failure) => values.documents[failure.index])
        .map((failure) => ({
          ...values.documents[failure.index],
          upload_error: failure.error,
        }));
      helpers.setTouched({}, false);
      helpers.setValues({ ...values, documents: failedRows }, false);
    } catch (error) {
      applyServerFieldErrors(error, helpers);
      toast.error(getErrorMessage(error, "Failed to submit bulk upload"));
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
      title={
        stage === "search" ? "Select Staff Member" : "Bulk Upload Documents"
      }
      description={
        stage === "search"
          ? "Search and select a staff member to upload multiple personnel documents"
          : "Upload multiple personnel documents at once (max 10 files)"
      }
      size="xl"
    >
      {stage === "search" && !isStaffMode ? (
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
          onSubmit={handleSubmit}
          enableReinitialize
        >
          {({ values, errors, touched, setFieldValue, dirty }) => (
            <Form className="space-y-6">
              <DirtyReporter dirty={dirty} onChange={setIsDirty} />

              {selectedStaff && !isStaffMode && (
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
              {selectedStaff && !isStaffMode && (
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <p className="text-sm text-slate-600">
                    Uploading for{" "}
                    <span className="font-semibold text-slate-900">
                      {selectedStaff.surname} {selectedStaff.first_name} (
                      {selectedStaff.service_no})
                    </span>
                  </p>
                </div>
              )}

              <FieldArray name="documents">
                {({ push, remove }) => (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-700">
                          Documents
                        </h4>
                        <p className="text-xs text-slate-500">
                          Add up to 10 files for this staff member
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => push({ ...emptyDocument })}
                        disabled={values.documents.length >= 10 || isLoading}
                        className="w-full sm:w-auto"
                      >
                        <Plus className="w-4 h-4 mr-2" />
                        Add Document
                      </Button>
                    </div>

                    {values.documents.map((doc, index) => {
                      const docErrors = (errors.documents?.[index] ||
                        {}) as Partial<
                        Record<keyof BulkStaffDocumentFormItem, string>
                      >;
                      const docTouched = (touched.documents?.[index] ||
                        {}) as Partial<
                        Record<keyof BulkStaffDocumentFormItem, boolean>
                      >;
                      const fieldError = (
                        field: keyof BulkStaffDocumentFormItem,
                      ) =>
                        docErrors[field] && docTouched[field]
                          ? docErrors[field]
                          : undefined;

                      return (
                        <div
                          key={`doc-${index}`}
                          className={`p-4 border rounded-xl space-y-4 ${
                            doc.upload_error
                              ? "border-red-300 bg-red-50/40"
                              : "border-slate-200"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <h4 className="text-sm font-semibold text-slate-700">
                              Document {index + 1}
                            </h4>
                            {values.documents.length > 1 && (
                              <button
                                type="button"
                                onClick={() => remove(index)}
                                disabled={isLoading}
                                className="inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-700"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Remove
                              </button>
                            )}
                          </div>

                          {doc.upload_error && (
                            <div className="flex items-start gap-2 p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                              <span>Upload failed: {doc.upload_error}</span>
                            </div>
                          )}

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-sm font-medium text-slate-700 mb-2">
                                Document Type{" "}
                                <span className="text-red-500">*</span>
                              </label>
                              <Field
                                as="select"
                                name={`documents.${index}.document_type`}
                                className={INPUT_CLASS}
                              >
                                <option value="">Select document type</option>
                                {getStaffDocumentTypeSelectEntries(
                                  doc.document_type,
                                ).map((entry) => (
                                  <option key={entry.key} value={entry.value}>
                                    {entry.label}
                                  </option>
                                ))}
                              </Field>
                              {fieldError("document_type") && (
                                <p className="mt-1 text-sm text-red-600">
                                  {fieldError("document_type")}
                                </p>
                              )}
                            </div>

                            <div>
                              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2">
                                <FileText className="w-4 h-4" />
                                Document Name{" "}
                                <span className="text-red-500">*</span>
                              </label>
                              <Field
                                name={`documents.${index}.document_name`}
                                type="text"
                                maxLength={255}
                                placeholder="Enter document name"
                                className={INPUT_CLASS}
                              />
                              {fieldError("document_name") && (
                                <p className="mt-1 text-sm text-red-600">
                                  {fieldError("document_name")}
                                </p>
                              )}
                            </div>

                            <div>
                              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2">
                                <Calendar className="w-4 h-4" />
                                Expiry Date
                              </label>
                              <Field
                                name={`documents.${index}.expires_at`}
                                type="date"
                                className={INPUT_CLASS}
                              />
                              {fieldError("expires_at") && (
                                <p className="mt-1 text-sm text-red-600">
                                  {fieldError("expires_at")}
                                </p>
                              )}
                            </div>

                            <div>
                              <label className="block text-sm font-medium text-slate-700 mb-2">
                                Notes
                              </label>
                              <Field
                                name={`documents.${index}.notes`}
                                type="text"
                                maxLength={1000}
                                placeholder="Optional notes"
                                className={INPUT_CLASS}
                              />
                              {fieldError("notes") && (
                                <p className="mt-1 text-sm text-red-600">
                                  {fieldError("notes")}
                                </p>
                              )}
                            </div>
                          </div>

                          <div>
                            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2">
                              <Upload className="w-4 h-4" />
                              File <span className="text-red-500">*</span>
                            </label>
                            <div className="flex items-center justify-between gap-4 border border-dashed border-slate-300 rounded-lg px-4 py-3 bg-slate-50">
                              <div className="flex items-center gap-3 min-w-0">
                                <FileText className="w-5 h-5 text-slate-400 shrink-0" />
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-slate-700 truncate">
                                    {doc.file
                                      ? doc.file.name
                                      : "No file selected"}
                                  </p>
                                  {doc.file && (
                                    <p className="text-xs text-slate-500">
                                      {formatFileSize(doc.file.size)}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <label className="text-sm font-medium text-ncos-green-700 hover:text-ncos-green-800 cursor-pointer shrink-0">
                                {doc.file ? "Change File" : "Select File"}
                                <input
                                  type="file"
                                  className="hidden"
                                  accept=".pdf,.jpg,.jpeg,.png"
                                  disabled={isLoading}
                                  onChange={(event) => {
                                    const file = event.currentTarget.files?.[0];
                                    if (file) {
                                      setFieldValue(
                                        `documents.${index}.file`,
                                        file,
                                      );
                                    }
                                    event.currentTarget.value = "";
                                  }}
                                />
                              </label>
                            </div>
                            {fieldError("file") && (
                              <p className="mt-1 text-sm text-red-600">
                                {fieldError("file")}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex justify-between items-center">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => push({ ...emptyDocument })}
                        disabled={values.documents.length >= 10 || isLoading}
                      >
                        <Plus className="w-4 h-4 mr-2" />
                        Add Another Document
                      </Button>
                      <p className="text-xs text-slate-500">
                        {values.documents.length}/10 documents
                      </p>
                    </div>
                  </div>
                )}
              </FieldArray>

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
                <Button type="submit" disabled={isLoading}>
                  {isLoading && (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  )}
                  Upload Documents
                </Button>
              </ModalFooter>
            </Form>
          )}
        </Formik>
      )}
    </Modal>
  );
}
