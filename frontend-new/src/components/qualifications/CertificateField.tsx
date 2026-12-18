import React, { useEffect, useState } from "react";
import { ErrorMessage, useFormikContext } from "formik";
import {
  AlertTriangle,
  Eye,
  File as FileIcon,
  FileText,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import {
  fileExtensionOf,
  isImagePath,
  useSignedFileUrl,
} from "@/lib/api/files";
import {
  CERTIFICATE_IMAGE_TYPES,
  certificateFileError,
} from "@/lib/api/staff-education";
import { CertificateButton } from "./CertificateButton";

interface CertificateFieldProps {
  /** Stored path of the current certificate when editing (education.url). */
  existingPath?: string | null;
  isOpen: boolean;
  /** True while the form is submitting. */
  disabled?: boolean;
  /** Upload percentage while a file is being sent, otherwise null. */
  uploadProgress?: number | null;
}

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Certificate picker for the qualification forms: shows the existing private file
 * (through a signed link), a local preview of a newly picked file, drag and drop,
 * and upload progress. Must be rendered inside <Formik> with a `url` field.
 */
export const CertificateField: React.FC<CertificateFieldProps> = ({
  existingPath,
  isOpen,
  disabled = false,
  uploadProgress = null,
}) => {
  const { values, setFieldValue, setFieldTouched } = useFormikContext<{
    url?: File;
  }>();
  const file = values.url instanceof File ? values.url : undefined;

  const [isReplacing, setIsReplacing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  // Local object URL for a picked image (revoked when it changes or on unmount)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  const existingIsImage = isImagePath(existingPath);
  const signed = useSignedFileUrl(existingPath, isOpen && !!existingPath);

  const pickFile = (picked: File) => {
    // Touch first (without validating) so the error shows as soon as the value is validated
    setFieldTouched("url", true, false);
    setFieldValue("url", picked, true);
    const isValid = certificateFileError(picked) === null;
    setPreviewUrl(
      isValid && CERTIFICATE_IMAGE_TYPES.includes(picked.type)
        ? URL.createObjectURL(picked)
        : null,
    );
  };

  const clearFile = () => {
    setFieldValue("url", undefined, true);
    setPreviewUrl(null);
    setIsReplacing(false);
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    // Reset so picking the same file again still fires a change
    event.target.value = "";
    if (picked) pickFile(picked);
  };

  const handleDragOver = (event: React.DragEvent<HTMLLabelElement>) => {
    // Without preventDefault the browser opens the dropped file and leaves the page
    event.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDrop = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) pickFile(dropped);
  };

  const showExisting = !!existingPath && !isReplacing && !file;

  return (
    <div className="md:col-span-2">
      <label className="flex items-center gap-2 mb-2 text-sm font-medium text-slate-700">
        <Upload className="w-4 h-4" />
        Certificate/Document
      </label>
      <div className="space-y-3">
        {showExisting ? (
          <div className="p-4 border rounded-lg border-slate-200 bg-slate-50">
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center flex-1 min-w-0 gap-3">
                {existingIsImage && signed.data ? (
                  <img
                    src={signed.data}
                    alt="Current certificate"
                    loading="lazy"
                    className="object-cover w-12 h-12 border rounded-lg border-slate-200 shrink-0"
                  />
                ) : existingIsImage ? (
                  <div className="flex items-center justify-center w-12 h-12 bg-blue-100 rounded-lg shrink-0">
                    {signed.isLoading ? (
                      <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-blue-600" />
                    )}
                  </div>
                ) : (
                  <div className="flex items-center justify-center w-12 h-12 bg-red-100 rounded-lg shrink-0">
                    <FileIcon className="w-6 h-6 text-red-600" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">
                    Certificate Attached
                  </p>
                  <p className="text-xs text-slate-500">
                    {signed.isMissing
                      ? "The file could not be found"
                      : `${fileExtensionOf(existingPath) || "Unknown"} file`}
                  </p>
                </div>
              </div>
              <div className="flex items-center w-full gap-2 sm:w-auto">
                {signed.data ? (
                  <a
                    href={signed.data}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-medium text-ncos-green-700 bg-ncos-green-100 rounded-lg hover:bg-ncos-green-200 transition-colors flex-1 sm:flex-none"
                  >
                    <Eye className="w-4 h-4" />
                    View
                  </a>
                ) : (
                  <CertificateButton
                    path={existingPath}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-medium text-ncos-green-700 bg-ncos-green-100 rounded-lg hover:bg-ncos-green-200 transition-colors flex-1 sm:flex-none disabled:opacity-60"
                  />
                )}
                <button
                  type="button"
                  onClick={() => setIsReplacing(true)}
                  disabled={disabled}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-slate-200 rounded-lg hover:bg-slate-300 transition-colors flex-1 sm:flex-none disabled:opacity-60"
                >
                  <RefreshCw className="w-4 h-4" />
                  Replace
                </button>
              </div>
            </div>
          </div>
        ) : file ? (
          <div className="relative p-4 border rounded-lg border-ncos-green-200 bg-ncos-green-50">
            <button
              type="button"
              onClick={clearFile}
              disabled={disabled}
              className="absolute p-1 text-red-600 transition-colors bg-red-100 rounded-full top-2 right-2 hover:bg-red-200 disabled:opacity-60"
              title={existingPath ? "Cancel replacement" : "Remove file"}
              aria-label={existingPath ? "Cancel replacement" : "Remove file"}
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-3 pr-8">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="New certificate preview"
                  className="object-cover w-12 h-12 rounded-lg shrink-0"
                />
              ) : (
                <div className="flex items-center justify-center w-12 h-12 bg-red-100 rounded-lg shrink-0">
                  <FileText className="w-6 h-6 text-red-600" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium truncate text-slate-900">
                  {file.name}
                </p>
                {certificateFileError(file) ? (
                  <p className="text-xs text-red-600">
                    {formatSize(file.size)} · Can't be uploaded (see below)
                  </p>
                ) : (
                  <p className="text-xs text-ncos-green-600">
                    {formatSize(file.size)} ·{" "}
                    {existingPath
                      ? "Will replace existing file on save"
                      : "Ready to upload"}
                  </p>
                )}
              </div>
            </div>
            {uploadProgress !== null && (
              <div className="mt-3" aria-live="polite">
                <div className="flex justify-between mb-1 text-xs text-slate-600">
                  <span>
                    {uploadProgress < 100 ? "Uploading…" : "Processing…"}
                  </span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="w-full h-1.5 overflow-hidden rounded-full bg-ncos-green-100">
                  <div
                    className="h-full transition-all rounded-full bg-ncos-green-600"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          <label
            onDragOver={handleDragOver}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-lg transition-colors ${
              disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
            } ${
              isDragging
                ? "border-ncos-green-500 bg-ncos-green-50"
                : "border-slate-300 bg-slate-50 hover:bg-slate-100"
            }`}
          >
            <div className="flex flex-col items-center justify-center pt-5 pb-6">
              <Upload className="w-8 h-8 mb-2 text-slate-400" />
              <p className="mb-2 text-sm text-slate-500">
                <span className="font-semibold">Click to upload</span> or drag
                and drop
              </p>
              <p className="text-xs text-slate-500">
                PDF, JPG, JPEG, or PNG (Max 5MB)
              </p>
            </div>
            <input
              type="file"
              className="hidden"
              accept=".pdf,.jpg,.jpeg,.png"
              disabled={disabled}
              onChange={handleInputChange}
            />
          </label>
        )}

        {isReplacing && !file && existingPath && (
          <button
            type="button"
            onClick={clearFile}
            disabled={disabled}
            className="text-sm underline text-slate-600 hover:text-slate-800"
          >
            Cancel and keep existing file
          </button>
        )}
        {file && existingPath && (
          <button
            type="button"
            onClick={clearFile}
            disabled={disabled}
            className="text-xs underline text-slate-600 hover:text-slate-800"
          >
            Cancel and keep existing file
          </button>
        )}
      </div>
      <ErrorMessage name="url">
        {(message) => (
          <p className="flex items-center gap-1 mt-1 text-sm text-red-600">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {message}
          </p>
        )}
      </ErrorMessage>
    </div>
  );
};
