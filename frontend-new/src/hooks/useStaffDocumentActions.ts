import { useCallback, useRef, useState } from "react";
import { toast } from "react-toastify";
import { getErrorMessage } from "@/lib/api/errors";
import {
  type BulkStaffDocumentResult,
  type CreateBulkStaffDocumentsDTO,
  type CreateStaffDocumentFormData,
  type StaffDocument,
  type UpdateStaffDocumentFormData,
  type UploadProgressCallback,
  useBulkCreateStaffDocuments,
  useCreateStaffDocument,
  useDeleteStaffDocument,
  useDownloadStaffDocument,
  useUpdateStaffDocument,
  useViewStaffDocument,
} from "@/lib/api/staff-documents";

/** Long enough for the new tab or the download to read the file. */
const BLOB_URL_LIFETIME_MS = 60_000;

type FileActionKind = "view" | "download";

function createBlobUrl(blob: Blob, mimeType?: string): string {
  const fileBlob =
    mimeType && blob.type !== mimeType
      ? new Blob([blob], { type: mimeType })
      : blob;
  return window.URL.createObjectURL(fileBlob);
}

function revokeLater(url: string) {
  window.setTimeout(() => URL.revokeObjectURL(url), BLOB_URL_LIFETIME_MS);
}

function triggerDownload(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function getFileExtensionFromMimeType(mimeType?: string | null): string {
  switch (mimeType) {
    case "application/pdf":
      return "pdf";
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    default:
      return "file";
  }
}

function buildFallbackFilename(document: StaffDocument): string {
  const hasExtension = document.document_name.includes(".");
  if (hasExtension) return document.document_name;
  const extension = getFileExtensionFromMimeType(document.mime_type);
  return `${document.document_name}.${extension}`;
}

/**
 * Handlers shared by the admin and self-service Personnel Documents pages:
 * opening/downloading files, submitting single and bulk uploads, and deleting.
 *
 * Submit handlers resolve on success (after toasting) and reject with the API
 * error, so the form can map field errors and stay open.
 */
export function useStaffDocumentActions() {
  const createDocument = useCreateStaffDocument();
  const updateDocument = useUpdateStaffDocument();
  const bulkCreateDocuments = useBulkCreateStaffDocuments();
  const deleteDocument = useDeleteStaffDocument();
  const viewDocumentFile = useViewStaffDocument();
  const downloadDocumentFile = useDownloadStaffDocument();

  // The ref blocks a second click in the same tick; the state drives the UI.
  const inFlightRef = useRef(new Set<string>());
  const [pendingFileActions, setPendingFileActions] = useState<string[]>([]);

  const startFileAction = useCallback(
    (kind: FileActionKind, id: number): string | null => {
      const key = `${kind}:${id}`;
      if (inFlightRef.current.has(key)) return null;
      inFlightRef.current.add(key);
      setPendingFileActions((prev) => [...prev, key]);
      return key;
    },
    [],
  );

  const finishFileAction = useCallback((key: string) => {
    inFlightRef.current.delete(key);
    setPendingFileActions((prev) => prev.filter((item) => item !== key));
  }, []);

  const isViewPending = useCallback(
    (id: number) => pendingFileActions.includes(`view:${id}`),
    [pendingFileActions],
  );

  const isDownloadPending = useCallback(
    (id: number) => pendingFileActions.includes(`download:${id}`),
    [pendingFileActions],
  );

  const viewFile = (document: StaffDocument) => {
    const key = startFileAction("view", document.id);
    if (!key) return;

    // Open the tab now, while still inside the click; browsers block
    // window.open calls made after an await.
    const tab = window.open("", "_blank");
    if (tab) {
      tab.opener = null;
      try {
        tab.document.title = "Loading document…";
        tab.document.body.textContent = "Loading document…";
      } catch {
        // Ignore: the tab is still usable for navigation.
      }
    }

    viewDocumentFile
      .mutateAsync(document.id)
      .then(({ blob, mimeType }) => {
        const fileUrl = createBlobUrl(blob, mimeType);
        if (tab && !tab.closed) {
          tab.location.href = fileUrl;
        } else {
          toast.info(
            "Your browser blocked the new tab. Allow pop-ups for this site, or use Download instead.",
          );
        }
        revokeLater(fileUrl);
      })
      .catch((error: unknown) => {
        tab?.close();
        toast.error(getErrorMessage(error, "Failed to open document"));
      })
      .finally(() => finishFileAction(key));
  };

  const downloadFile = (document: StaffDocument) => {
    const key = startFileAction("download", document.id);
    if (!key) return;

    downloadDocumentFile
      .mutateAsync(document.id)
      .then(({ blob, filename, mimeType }) => {
        const fileUrl = createBlobUrl(blob, mimeType);
        triggerDownload(fileUrl, filename || buildFallbackFilename(document));
        revokeLater(fileUrl);
      })
      .catch((error: unknown) => {
        toast.error(getErrorMessage(error, "Failed to download document"));
      })
      .finally(() => finishFileAction(key));
  };

  /** Create (no id) or update a document. Rejects with the API error. */
  const submitDocument = async (
    formData: CreateStaffDocumentFormData | UpdateStaffDocumentFormData,
    documentId?: number,
    onProgress?: UploadProgressCallback,
  ): Promise<void> => {
    if (documentId) {
      const updateData = formData as UpdateStaffDocumentFormData;
      await updateDocument.mutateAsync({
        id: documentId,
        data: {
          ...updateData,
          document_type: updateData.document_type || undefined,
        },
        onProgress,
      });
      toast.success("Document update submitted for approval");
      return;
    }

    const createData = formData as CreateStaffDocumentFormData;
    if (!createData.document_type || !createData.file) {
      throw new Error("Document type and file are required");
    }
    await createDocument.mutateAsync({
      data: {
        service_no: createData.service_no,
        document_type: createData.document_type,
        document_name: createData.document_name,
        file: createData.file,
        notes: createData.notes,
        expires_at: createData.expires_at,
      },
      onProgress,
    });
    toast.success("Document submitted for approval");
  };

  /**
   * Bulk upload. Resolves with the server result; when `errors` is non-empty
   * some documents failed and the caller should keep those rows.
   */
  const submitBulk = async (
    payload: CreateBulkStaffDocumentsDTO,
    onProgress?: UploadProgressCallback,
  ): Promise<BulkStaffDocumentResult> => {
    const response = await bulkCreateDocuments.mutateAsync({
      data: payload,
      onProgress,
    });
    const result: BulkStaffDocumentResult = {
      created: response.data?.created ?? [],
      errors: response.data?.errors ?? [],
    };

    if (result.errors.length > 0) {
      toast.warning(
        `${result.created.length} document(s) submitted for approval, ${result.errors.length} failed. Fix the failed rows and try again.`,
      );
    } else {
      toast.success("Bulk document upload submitted for approval");
    }
    return result;
  };

  /** Deletes a document; resolves true on success (errors are toasted). */
  const removeDocument = async (document: StaffDocument): Promise<boolean> => {
    try {
      await deleteDocument.mutateAsync(document.id);
      toast.success("Document deleted successfully");
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete document"));
      return false;
    }
  };

  return {
    viewFile,
    downloadFile,
    isViewPending,
    isDownloadPending,
    submitDocument,
    submitBulk,
    removeDocument,
    isSubmitting: createDocument.isPending || updateDocument.isPending,
    isBulkSubmitting: bulkCreateDocuments.isPending,
    isDeleting: deleteDocument.isPending,
  };
}
