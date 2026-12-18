import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiClient } from "../apiClient";
import { changeRequestQueryKeys } from "../change-requests/changeRequestService";
import { dashboardQueryKeys } from "../dashboard/dashboardService";
import type { ApiResponse, PaginatedResponse, QueryOptions } from "../types";
import type {
  AssignRoleDTO,
  ChangeRequestResponse,
  CreateStaffDTO,
  Role,
  Staff,
  StaffFilters,
  StaffIDCardData,
  UpdateStaffDTO,
} from "./types";

/**
 * Staff Service
 * Handles all staff-related API calls
 */
class StaffService {
  private readonly baseUrl = "/staff";

  /**
   * Get paginated list of staff with filters
   */
  async getAll(
    options?: QueryOptions,
    filters?: StaffFilters,
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<Staff>> {
    const params = { ...options, ...filters };
    const response = await apiClient.get<{ data: PaginatedResponse<Staff> }>(
      this.baseUrl,
      { params, signal },
    );
    return response.data.data;
  }

  /**
   * Get single staff by service number
   */
  async getByServiceNo(serviceNo: string): Promise<ApiResponse<Staff>> {
    const response = await apiClient.get<ApiResponse<Staff>>(
      `${this.baseUrl}/${serviceNo}`,
    );
    return response.data;
  }

  /**
   * Create new staff (submits change request)
   */
  async create(
    data: CreateStaffDTO,
  ): Promise<ApiResponse<ChangeRequestResponse>> {
    const formData = this.toFormData(data);
    const response = await apiClient.post<ApiResponse<ChangeRequestResponse>>(
      this.baseUrl,
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
      },
    );
    return response.data;
  }

  /**
   * Update staff (submits change request)
   */
  async update(
    serviceNo: string,
    data: UpdateStaffDTO,
  ): Promise<ApiResponse<ChangeRequestResponse>> {
    const formData = this.toFormData(data);
    // Laravel doesn't support PUT with multipart, so we use POST with _method
    formData.append("_method", "PUT");
    const response = await apiClient.post<ApiResponse<ChangeRequestResponse>>(
      `${this.baseUrl}/${serviceNo}`,
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
      },
    );
    return response.data;
  }

  /**
   * Delete staff
   */
  async delete(serviceNo: string): Promise<void> {
    await apiClient.delete(`${this.baseUrl}/${serviceNo}`);
  }

  /**
   * Get ID card data (public endpoint - no authentication required)
   */
  /**
   * The staff directory as a CSV file, built on the server with the given filters.
   * Identity, bank and next-of-kin columns are included only for staff.export_sensitive.
   */
  async exportCsv(filters: Record<string, string | undefined>): Promise<Blob> {
    const params = Object.fromEntries(
      Object.entries(filters).filter(([, value]) => value !== undefined && value !== ""),
    );
    const response = await apiClient.get<Blob>("/staff/export/csv", {
      params,
      responseType: "blob",
      // All staff can take a while to write out.
      timeout: 5 * 60 * 1000,
    });
    return response.data;
  }

  async getIDCard(
    serviceNo: string,
    code: string,
  ): Promise<ApiResponse<StaffIDCardData>> {
    const response = await apiClient.get<ApiResponse<StaffIDCardData>>(
      `/staff/id-card/${encodeURIComponent(serviceNo)}`,
      { withCredentials: false, params: { code } },
    );
    return response.data;
  }

  /**
   * Get the full ID card data for printing (needs staff.view; includes IPPIS and DOB)
   */
  async getPrintableIDCard(
    serviceNo: string,
  ): Promise<ApiResponse<StaffIDCardData>> {
    const response = await apiClient.get<ApiResponse<StaffIDCardData>>(
      `/staff/${encodeURIComponent(serviceNo)}/id-card`,
    );
    return response.data;
  }

  /**
   * Assign role to staff
   */
  async assignRole(
    serviceNo: string,
    data: AssignRoleDTO,
  ): Promise<ApiResponse<Staff>> {
    const response = await apiClient.post<ApiResponse<Staff>>(
      `${this.baseUrl}/${serviceNo}/roles`,
      data,
    );
    return response.data;
  }

  /**
   * Remove role from staff
   */
  async removeRole(
    serviceNo: string,
    roleId: number,
  ): Promise<ApiResponse<Staff>> {
    const response = await apiClient.delete<ApiResponse<Staff>>(
      `${this.baseUrl}/${serviceNo}/roles/${roleId}`,
    );
    return response.data;
  }

  /**
   * Get all available roles
   */
  async getRoles(): Promise<ApiResponse<Role[]>> {
    const response = await apiClient.get<ApiResponse<Role[]>>("/roles");
    return response.data;
  }

  /**
   * Change password for currently authenticated staff
   */
  async changePassword(data: {
    current_password: string;
    password: string;
    password_confirmation: string;
  }): Promise<ApiResponse<{ message: string }>> {
    const response = await apiClient.post<ApiResponse<{ message: string }>>(
      `${this.baseUrl}/change-password`,
      data,
    );
    return response.data;
  }

  /**
   * Reset password for a staff member (Admin only)
   */
  async resetPassword(
    serviceNo: string,
    data: { password: string; password_confirmation: string },
  ): Promise<ApiResponse<{ message: string }>> {
    const response = await apiClient.post<ApiResponse<{ message: string }>>(
      `${this.baseUrl}/${serviceNo}/reset-password`,
      data,
    );
    return response.data;
  }

  /**
   * Convert DTO to FormData for file uploads
   */
  private toFormData(data: CreateStaffDTO | UpdateStaffDTO): FormData {
    const formData = new FormData();

    // Helper to convert value to FormData-compatible string
    const toFormValue = (value: unknown): string => {
      if (typeof value === "boolean") {
        // Laravel expects "1" or "0" for boolean fields in FormData
        return value ? "1" : "0";
      }
      return String(value);
    };

    // Handle nested objects and arrays
    Object.entries(data).forEach(([key, value]) => {
      // Skip undefined, null, AND empty strings - only send values that have actual data
      if (value === undefined || value === null || value === "") return;

      if (key === "photo" && value instanceof File) {
        formData.append(key, value);
      } else if (key === "details" && typeof value === "object") {
        // Flatten details object - only include non-empty values
        Object.entries(value).forEach(([detailKey, detailValue]) => {
          // Skip empty values in nested objects too
          if (
            detailValue !== undefined &&
            detailValue !== null &&
            detailValue !== ""
          ) {
            formData.append(`details[${detailKey}]`, toFormValue(detailValue));
          }
        });
      } else if (key === "education" && Array.isArray(value)) {
        // Flatten education array
        value.forEach((edu, index) => {
          Object.entries(edu).forEach(([eduKey, eduValue]) => {
            if (eduValue !== undefined && eduValue !== null) {
              if (eduKey === "url" && eduValue instanceof File) {
                formData.append(`education[${index}][${eduKey}]`, eduValue);
              } else {
                formData.append(
                  `education[${index}][${eduKey}]`,
                  toFormValue(eduValue),
                );
              }
            }
          });
        });
      } else {
        formData.append(key, toFormValue(value));
      }
    });

    return formData;
  }
}

// Export singleton instance
export const staffService = new StaffService();

/**
 * React Query Hooks
 */

// Query keys
export const staffQueryKeys = {
  all: ["staff"] as const,
  lists: () => [...staffQueryKeys.all, "list"] as const,
  list: (options?: QueryOptions, filters?: StaffFilters) =>
    [...staffQueryKeys.lists(), options, filters] as const,
  details: () => [...staffQueryKeys.all, "detail"] as const,
  detail: (serviceNo: string) =>
    [...staffQueryKeys.details(), serviceNo] as const,
  idCard: (serviceNo: string) =>
    [...staffQueryKeys.all, "idCard", serviceNo] as const,
  printableIdCard: (serviceNo: string) =>
    [...staffQueryKeys.all, "printableIdCard", serviceNo] as const,
  roles: () => ["roles"] as const,
};

/**
 * Hook to fetch paginated staff list
 */
export const useStaffList = (
  options?: QueryOptions,
  filters?: StaffFilters,
  queryOptions?: { enabled?: boolean },
) => {
  return useQuery({
    queryKey: staffQueryKeys.list(options, filters),
    // Passing the abort signal cancels a request that a newer search/filter/page replaced
    queryFn: ({ signal }) => staffService.getAll(options, filters, signal),
    staleTime: 1000 * 60 * 1, // 1 minute
    // Keep showing the previous page while the next one loads (no blank skeleton flash)
    placeholderData: keepPreviousData,
    // Changes are submitted for approval, so the list rarely changes under the user;
    // refetching on every tab focus only re-ran the heaviest query.
    refetchOnWindowFocus: false,
    ...queryOptions,
  });
};

/**
 * Hook to fetch single staff by service number
 */
export const useStaff = (serviceNo: string, enabled: boolean = true) => {
  return useQuery({
    queryKey: staffQueryKeys.detail(serviceNo),
    queryFn: () => staffService.getByServiceNo(serviceNo),
    enabled: enabled && !!serviceNo,
    staleTime: 1000 * 30,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });
};

/**
 * Hook to fetch staff ID card data (public endpoint)
 */
export const useStaffIDCard = (
  serviceNo: string,
  code: string,
  enabled: boolean = true,
) => {
  return useQuery({
    queryKey: [...staffQueryKeys.idCard(serviceNo), code],
    queryFn: () => staffService.getIDCard(serviceNo, code),
    enabled: enabled && !!serviceNo && !!code,
    staleTime: 1000 * 60 * 10,
    // An unknown service number will not appear on retry
    retry: (failureCount, error) =>
      (error as { status?: number })?.status !== 404 && failureCount < 2,
  });
};

/**
 * Hook to fetch the full ID card data for printing (authenticated)
 */
export const useStaffPrintableIDCard = (
  serviceNo: string,
  enabled: boolean = true,
) => {
  return useQuery({
    queryKey: staffQueryKeys.printableIdCard(serviceNo),
    queryFn: () => staffService.getPrintableIDCard(serviceNo),
    enabled: enabled && !!serviceNo,
    staleTime: 1000 * 60 * 10,
    retry: false,
  });
};

/**
 * Hook to create staff
 */
export const useCreateStaff = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateStaffDTO) => staffService.create(data),
    onSuccess: () => {
      // Invalidate all staff-related queries to ensure fresh data
      queryClient.invalidateQueries({
        queryKey: staffQueryKeys.all,
        refetchType: "all",
      });
    },
  });
};

/**
 * Hook to update staff
 */
export const useUpdateStaff = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      serviceNo,
      data,
    }: {
      serviceNo: string;
      data: UpdateStaffDTO;
    }) => staffService.update(serviceNo, data),
    onSuccess: async (_, variables) => {
      // Invalidate all staff-related queries to ensure fresh data
      await queryClient.invalidateQueries({
        queryKey: staffQueryKeys.all,
        refetchType: "all",
      });

      // Force refetch the specific staff detail to get latest DB state
      await queryClient.refetchQueries({
        queryKey: staffQueryKeys.detail(variables.serviceNo),
        type: "active",
      });

      // Invalidate change requests to update pending count badge
      await queryClient.invalidateQueries({
        queryKey: changeRequestQueryKeys.all,
      });

      // Invalidate dashboard stats to update pending count
      await queryClient.invalidateQueries({
        queryKey: dashboardQueryKeys.all,
      });
    },
  });
};

/**
 * Hook to delete staff
 */
export const useDeleteStaff = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (serviceNo: string) => staffService.delete(serviceNo),
    onSuccess: () => {
      // Invalidate all staff-related queries to ensure fresh data
      queryClient.invalidateQueries({
        queryKey: staffQueryKeys.all,
        refetchType: "all",
      });
    },
  });
};

/**
 * Hook to assign role to staff
 */
export const useAssignRole = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      serviceNo,
      data,
    }: {
      serviceNo: string;
      data: AssignRoleDTO;
    }) => staffService.assignRole(serviceNo, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: staffQueryKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: staffQueryKeys.detail(variables.serviceNo),
      });
    },
  });
};

/**
 * Hook to remove role from staff
 */
export const useRemoveRole = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      serviceNo,
      roleId,
    }: {
      serviceNo: string;
      roleId: number;
    }) => staffService.removeRole(serviceNo, roleId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: staffQueryKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: staffQueryKeys.detail(variables.serviceNo),
      });
    },
  });
};

/**
 * Hook to fetch all available roles
 */
export const useRoles = () => {
  return useQuery({
    queryKey: staffQueryKeys.roles(),
    queryFn: () => staffService.getRoles(),
    staleTime: 1000 * 60 * 30, // 30 minutes - roles don't change often
  });
};

/**
 * Hook to change password for currently authenticated staff
 */
export const useChangePassword = () => {
  return useMutation({
    mutationFn: (data: {
      current_password: string;
      password: string;
      password_confirmation: string;
    }) => staffService.changePassword(data),
  });
};

/**
 * Hook to reset password for a staff member (Admin only)
 */
export const useResetPassword = () => {
  return useMutation({
    mutationFn: ({
      serviceNo,
      data,
    }: {
      serviceNo: string;
      data: { password: string; password_confirmation: string };
    }) => staffService.resetPassword(serviceNo, data),
  });
};
