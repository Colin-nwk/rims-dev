import type { AxiosProgressEvent, AxiosRequestConfig } from "axios";
import { apiClient } from "../apiClient";
import { getErrorMessage, getErrorStatus } from "../errors";
import type { ApiError, ApiResponse } from "../types";
import type {
  BulkStaffDocumentResult,
  CreateBulkStaffDocumentsDTO,
  CreateStaffDocumentDTO,
  RejectStaffDocumentDTO,
  StaffDocument,
  StaffDocumentFileResponse,
  StaffDocumentFilters,
  StaffDocumentListOptions,
  StaffDocumentListResponse,
  UpdateStaffDocumentDTO,
  UploadProgressCallback,
} from "./types";

const baseUrl = "/staff-documents";

/** Uploads can take far longer than the client's default 60 s timeout. */
const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

const FILE_NOT_FOUND_MESSAGE =
  "The document file could not be found. It may have been removed.";

function uploadConfig(onProgress?: UploadProgressCallback): AxiosRequestConfig {
  return {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: UPLOAD_TIMEOUT_MS,
    onUploadProgress: onProgress
      ? (event: AxiosProgressEvent) => {
          onProgress(
            event.total
              ? Math.min(100, Math.round((event.loaded * 100) / event.total))
              : null,
          );
        }
      : undefined,
  };
}

/**
 * View/download use responseType "blob"; the API client already turns a JSON
 * error body into an ApiError. Give a missing file a clearer message.
 */
function toFileError(error: unknown, fallback: string): ApiError {
  const status = getErrorStatus(error) ?? 500;
  return {
    message:
      status === 404 ? FILE_NOT_FOUND_MESSAGE : getErrorMessage(error, fallback),
    status,
  };
}

function toFormData(data: object): FormData {
  const formData = new FormData();

  Object.entries(data).forEach(([key, value]) => {
    if (value === undefined || value === null) return;

    if (value instanceof File) {
      formData.append(key, value);
      return;
    }

    if (typeof value === "string" || typeof value === "number") {
      formData.append(key, value.toString());
    }
  });

  return formData;
}

function buildBulkFormData(data: CreateBulkStaffDocumentsDTO): FormData {
  const formData = new FormData();
  formData.append("service_no", data.service_no);

  data.documents.forEach((doc, index) => {
    formData.append(`documents[${index}][document_type]`, doc.document_type);
    formData.append(`documents[${index}][document_name]`, doc.document_name);
    formData.append(`documents[${index}][file]`, doc.file);

    if (doc.notes !== undefined) {
      formData.append(`documents[${index}][notes]`, doc.notes);
    }

    if (doc.expires_at !== undefined) {
      formData.append(`documents[${index}][expires_at]`, doc.expires_at);
    }
  });

  return formData;
}

function getFilenameFromDisposition(
  contentDisposition: string | undefined,
): string | undefined {
  if (!contentDisposition) return undefined;

  const match = contentDisposition.match(
    /filename\*?=(?:UTF-8''|")?([^;"\n]+)/i,
  );
  if (!match?.[1]) return undefined;

  return decodeURIComponent(match[1].replace(/"/g, "").trim());
}

export const staffDocumentService = {
  async getAll(
    options?: StaffDocumentListOptions,
    filters?: StaffDocumentFilters,
    signal?: AbortSignal,
  ): Promise<StaffDocumentListResponse> {
    const params = { ...options, ...filters };
    const response = await apiClient.get<{
      data: StaffDocumentListResponse;
    }>(baseUrl, { params, signal });
    return response.data.data;
  },

  async getById(id: number): Promise<ApiResponse<StaffDocument>> {
    const response = await apiClient.get<ApiResponse<StaffDocument>>(
      `${baseUrl}/${id}`,
    );
    return response.data;
  },

  async create(
    data: CreateStaffDocumentDTO,
    onProgress?: UploadProgressCallback,
  ): Promise<ApiResponse<Record<string, unknown>>> {
    const formData = toFormData(data);
    const response = await apiClient.post<ApiResponse<Record<string, unknown>>>(
      baseUrl,
      formData,
      uploadConfig(onProgress),
    );
    return response.data;
  },

  async update(
    id: number,
    data: UpdateStaffDocumentDTO,
    onProgress?: UploadProgressCallback,
  ): Promise<ApiResponse<Record<string, unknown>>> {
    const formData = toFormData(data);
    formData.append("_method", "PUT");
    const response = await apiClient.post<ApiResponse<Record<string, unknown>>>(
      `${baseUrl}/${id}`,
      formData,
      uploadConfig(onProgress),
    );
    return response.data;
  },

  async delete(id: number): Promise<void> {
    await apiClient.delete(`${baseUrl}/${id}`);
  },

  /**
   * 201 with `data.errors` listing any documents that failed; throws when all fail.
   */
  async bulkCreate(
    data: CreateBulkStaffDocumentsDTO,
    onProgress?: UploadProgressCallback,
  ): Promise<ApiResponse<BulkStaffDocumentResult>> {
    const formData = buildBulkFormData(data);
    const response = await apiClient.post<ApiResponse<BulkStaffDocumentResult>>(
      `${baseUrl}/bulk`,
      formData,
      uploadConfig(onProgress),
    );
    return response.data;
  },

  async verify(id: number): Promise<ApiResponse<StaffDocument>> {
    const response = await apiClient.post<ApiResponse<StaffDocument>>(
      `${baseUrl}/${id}/verify`,
    );
    return response.data;
  },

  async reject(
    id: number,
    data: RejectStaffDocumentDTO,
  ): Promise<ApiResponse<StaffDocument>> {
    const response = await apiClient.post<ApiResponse<StaffDocument>>(
      `${baseUrl}/${id}/reject`,
      data,
    );
    return response.data;
  },

  async view(id: number): Promise<StaffDocumentFileResponse> {
    const response = await apiClient
      .get<Blob>(`${baseUrl}/${id}/view`, { responseType: "blob" })
      .catch((error: unknown) => {
        throw toFileError(error, "Failed to open document");
      });
    return {
      blob: response.data,
      filename: getFilenameFromDisposition(
        response.headers["content-disposition"],
      ),
      mimeType: response.headers["content-type"],
    };
  },

  async download(id: number): Promise<StaffDocumentFileResponse> {
    const response = await apiClient
      .get<Blob>(`${baseUrl}/${id}/download`, { responseType: "blob" })
      .catch((error: unknown) => {
        throw toFileError(error, "Failed to download document");
      });
    return {
      blob: response.data,
      filename: getFilenameFromDisposition(
        response.headers["content-disposition"],
      ),
      mimeType: response.headers["content-type"],
    };
  },
};
