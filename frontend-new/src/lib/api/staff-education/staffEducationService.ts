import type { AxiosProgressEvent, AxiosRequestConfig } from "axios";
import { apiClient } from "../apiClient";
import type { ApiResponse, PaginatedResponse, QueryOptions } from "../types";
import type {
  CreateStaffEducationDTO,
  StaffEducation,
  StaffEducationFilters,
  StaffEducationStats,
  UpdateStaffEducationDTO,
  UploadProgressHandler,
} from "./types";

/** Uploads can take longer than the client's default 60s timeout on slow links. */
const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

export interface StaffEducationUploadOptions {
  onUploadProgress?: UploadProgressHandler;
}

/** Request config for a multipart write; adds progress and a longer timeout when a file is sent. */
const multipartConfig = (
  hasFile: boolean,
  options?: StaffEducationUploadOptions,
): AxiosRequestConfig => {
  const config: AxiosRequestConfig = {
    headers: { "Content-Type": "multipart/form-data" },
  };
  if (!hasFile) return config;

  config.timeout = UPLOAD_TIMEOUT_MS;
  const onProgress = options?.onUploadProgress;
  if (onProgress) {
    config.onUploadProgress = (event: AxiosProgressEvent) => {
      if (event.total) {
        onProgress(Math.round((event.loaded * 100) / event.total));
      }
    };
  }
  return config;
};

// Extended paginated response with stats
export interface StaffEducationPaginatedResponse extends PaginatedResponse<StaffEducation> {
  stats: StaffEducationStats;
}

/**
 * Staff Education Service
 * Handles all staff education-related API calls
 */
class StaffEducationService {
  private readonly baseUrl = "/staff-education";

  /**
   * Get paginated list of staff education records with filters
   */
  async getAll(
    options?: QueryOptions,
    filters?: StaffEducationFilters,
    signal?: AbortSignal,
  ): Promise<StaffEducationPaginatedResponse> {
    const params = { ...options, ...filters };
    const response = await apiClient.get<{
      data: StaffEducationPaginatedResponse;
    }>(this.baseUrl, { params, signal });
    return response.data.data;
  }

  /**
   * Get single education record by ID
   */
  async getById(id: number): Promise<ApiResponse<StaffEducation>> {
    const response = await apiClient.get<ApiResponse<StaffEducation>>(
      `${this.baseUrl}/${id}`,
    );
    return response.data;
  }

  /**
   * Create new education record
   */
  async create(
    data: CreateStaffEducationDTO,
    options?: StaffEducationUploadOptions,
  ): Promise<ApiResponse<StaffEducation>> {
    const formData = this.toFormData(data);
    const response = await apiClient.post<ApiResponse<StaffEducation>>(
      this.baseUrl,
      formData,
      multipartConfig(data.url instanceof File, options),
    );
    return response.data;
  }

  /**
   * Update education record
   */
  async update(
    id: number,
    data: UpdateStaffEducationDTO,
    options?: StaffEducationUploadOptions,
  ): Promise<ApiResponse<StaffEducation>> {
    const formData = this.toFormData(data);
    // Laravel doesn't support PUT with multipart, so we use POST with _method
    formData.append("_method", "PUT");
    const response = await apiClient.post<ApiResponse<StaffEducation>>(
      `${this.baseUrl}/${id}`,
      formData,
      multipartConfig(data.url instanceof File, options),
    );
    return response.data;
  }

  /**
   * Delete education record
   */
  async delete(id: number): Promise<void> {
    await apiClient.delete(`${this.baseUrl}/${id}`);
  }

  /**
   * Convert DTO to FormData for file uploads
   */
  private toFormData(
    data: CreateStaffEducationDTO | UpdateStaffEducationDTO,
  ): FormData {
    const formData = new FormData();

    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        if (value instanceof File) {
          formData.append(key, value);
        } else if (typeof value === "string" || typeof value === "number") {
          formData.append(key, value.toString());
        }
      }
    });

    return formData;
  }
}

export const staffEducationService = new StaffEducationService();
