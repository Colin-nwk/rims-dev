import { useMemo } from "react";
import { ErrorMessage, Field, useFormikContext } from "formik";
import {
  Calendar,
  Eye,
  File as FileIcon,
  FileText,
  Image as ImageIcon,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import {
  type StaffDocument,
  getStaffDocumentTypeLabel,
  getStaffDocumentTypeSelectEntries,
} from "@/lib/api/staff-documents";

interface StaffDocumentFormFieldsProps {
  /** The saved document when editing. */
  document?: StaffDocument | null;
  /** Document type the form started with (keeps legacy values selectable). */
  initialDocumentType?: string;
  /** Newly chosen file, if any. */
  selectedFile: File | null;
  /** Object URL preview for an image file. */
  previewUrl: string | null;
  isReplacingFile: boolean;
  onStartReplaceFile: () => void;
  onCancelReplaceFile: () => void;
  onFileSelected: (file: File) => void;
  onRemoveFile: () => void;
  onViewFile?: (document: StaffDocument) => void;
  isViewFilePending?: boolean;
  maxFileSizeLabel: string;
  disabled?: boolean;
}

function isImageMimeType(mimeType: string | null | undefined): boolean {
  return !!mimeType && mimeType.startsWith("image/");
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

const INPUT_CLASS =
  "w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500";

/** Fields shared by the admin and self-service document forms (inside <Formik>). */
export function StaffDocumentFormFields({
  document,
  initialDocumentType,
  selectedFile,
  previewUrl,
  isReplacingFile,
  onStartReplaceFile,
  onCancelReplaceFile,
  onFileSelected,
  onRemoveFile,
  onViewFile,
  isViewFilePending = false,
  maxFileSizeLabel,
  disabled = false,
}: StaffDocumentFormFieldsProps) {
  const documentTypeSelectOptions = useMemo(
    () =>
      getStaffDocumentTypeSelectEntries(initialDocumentType).map((entry) => (
        <option key={entry.key} value={entry.value}>
          {entry.label}
        </option>
      )),
    [initialDocumentType],
  );

  const hasSavedFile = !!document?.file_path;
  const { errors } = useFormikContext<{ file?: unknown }>();
  const fileError = typeof errors.file === "string" ? errors.file : null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="md:col-span-2">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2">
          <FileText className="w-4 h-4" />
          Document Name <span className="text-red-500">*</span>
        </label>
        <Field
          name="document_name"
          type="text"
          maxLength={255}
          placeholder="Enter document name"
          className={INPUT_CLASS}
          disabled={disabled}
        />
        <ErrorMessage
          name="document_name"
          component="p"
          className="mt-1 text-sm text-red-600"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700 mb-2">
          Document Type <span className="text-red-500">*</span>
        </label>
        <Field
          as="select"
          name="document_type"
          className={INPUT_CLASS}
          disabled={disabled}
        >
          <option value="">Select document type</option>
          {documentTypeSelectOptions}
        </Field>
        <ErrorMessage
          name="document_type"
          component="p"
          className="mt-1 text-sm text-red-600"
        />
      </div>

      <div>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2">
          <Calendar className="w-4 h-4" />
          Expiry Date
        </label>
        <Field
          name="expires_at"
          type="date"
          className={INPUT_CLASS}
          disabled={disabled}
        />
        <ErrorMessage
          name="expires_at"
          component="p"
          className="mt-1 text-sm text-red-600"
        />
      </div>

      <div className="md:col-span-2">
        <label className="block text-sm font-medium text-slate-700 mb-2">
          Notes
        </label>
        <Field
          as="textarea"
          name="notes"
          rows={3}
          maxLength={1000}
          placeholder="Optional notes about this document"
          className={INPUT_CLASS}
          disabled={disabled}
        />
        <ErrorMessage
          name="notes"
          component="p"
          className="mt-1 text-sm text-red-600"
        />
      </div>

      <div className="md:col-span-2">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2">
          <Upload className="w-4 h-4" />
          Document File
        </label>
        <div className="space-y-3">
          {document && hasSavedFile && !isReplacingFile && !selectedFile ? (
            <div className="p-4 border border-slate-200 rounded-lg bg-slate-50">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {isImageMimeType(document.mime_type) ? (
                    <div className="w-12 h-12 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-6 h-6 text-blue-600" />
                    </div>
                  ) : (
                    <div className="w-12 h-12 rounded-lg bg-red-100 flex items-center justify-center shrink-0">
                      <FileIcon className="w-6 h-6 text-red-600" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">
                      {document.document_name}
                    </p>
                    <p className="text-xs text-slate-500 uppercase">
                      {getStaffDocumentTypeLabel(document.document_type)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {onViewFile && (
                    <button
                      type="button"
                      onClick={() => onViewFile(document)}
                      disabled={isViewFilePending}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-medium text-ncos-green-700 bg-ncos-green-100 rounded-lg hover:bg-ncos-green-200 transition-colors flex-1 sm:flex-none disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isViewFilePending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                      View
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onStartReplaceFile}
                    disabled={disabled}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-slate-200 rounded-lg hover:bg-slate-300 transition-colors flex-1 sm:flex-none"
                  >
                    Replace
                  </button>
                </div>
              </div>
            </div>
          ) : selectedFile ? (
            <div className="relative p-4 border border-ncos-green-200 rounded-lg bg-ncos-green-50">
              <button
                type="button"
                onClick={onRemoveFile}
                disabled={disabled}
                className="absolute top-2 right-2 p-1 bg-red-100 text-red-600 rounded-full hover:bg-red-200 transition-colors"
                title={hasSavedFile ? "Cancel replacement" : "Remove file"}
              >
                <X className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-3 pr-8">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="New document preview"
                    className="w-12 h-12 rounded-lg object-cover shrink-0"
                  />
                ) : selectedFile.type === "application/pdf" ? (
                  <div className="w-12 h-12 rounded-lg bg-red-100 flex items-center justify-center shrink-0">
                    <FileText className="w-6 h-6 text-red-600" />
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-slate-200 flex items-center justify-center shrink-0">
                    <FileIcon className="w-6 h-6 text-slate-600" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {selectedFile.name}
                  </p>
                  {fileError ? (
                    <p className="text-xs text-red-600">
                      {formatFileSize(selectedFile.size)} · Can't be uploaded
                      (see below)
                    </p>
                  ) : (
                    <p className="text-xs text-ncos-green-600">
                      {formatFileSize(selectedFile.size)} ·{" "}
                      {hasSavedFile
                        ? "Will replace existing file on save"
                        : "Ready to upload"}
                    </p>
                  )}
                </div>
              </div>
              {hasSavedFile && (
                <button
                  type="button"
                  onClick={onCancelReplaceFile}
                  disabled={disabled}
                  className="mt-3 text-xs text-slate-600 hover:text-slate-800 underline"
                >
                  Cancel and keep existing file
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-center w-full">
              <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-slate-300 border-dashed rounded-lg cursor-pointer bg-slate-50 hover:bg-slate-100 transition-colors">
                <div className="flex flex-col items-center justify-center pt-5 pb-6">
                  <Upload className="w-8 h-8 mb-2 text-slate-400" />
                  <p className="mb-2 text-sm text-slate-500">
                    <span className="font-semibold">Click to upload</span> or
                    drag and drop
                  </p>
                  <p className="text-xs text-slate-500">
                    PDF, JPG, JPEG, or PNG (Max {maxFileSizeLabel})
                  </p>
                </div>
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png"
                  disabled={disabled}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) onFileSelected(file);
                    // Allow picking the same file again after removing it
                    event.target.value = "";
                  }}
                />
              </label>
            </div>
          )}
          {isReplacingFile && !selectedFile && hasSavedFile && (
            <button
              type="button"
              onClick={onCancelReplaceFile}
              className="text-sm text-slate-600 hover:text-slate-800 underline"
            >
              Cancel and keep existing file
            </button>
          )}
        </div>
        <ErrorMessage
          name="file"
          component="p"
          className="mt-1 text-sm text-red-600"
        />
      </div>
    </div>
  );
}
