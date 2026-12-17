import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { apiClient } from "../apiClient";
import { changeRequestQueryKeys } from "../change-requests/changeRequestService";
import { dashboardQueryKeys } from "../dashboard/dashboardService";
import { rolesQueryKeys } from "../roles/rolesService";
import type { ApiResponse, PaginatedResponse } from "../types";
import type {
  AdminUser,
  CreateUserDTO,
  UpdateUserDTO,
  AssignRoleDTO,
  UserFilters,
  UsersPage,
} from "./types";

type UsersListResponse = ApiResponse<PaginatedResponse<AdminUser>> & {
  meta?: { status_counts?: UsersPage["status_counts"] };
};

/**
 * Users Service
 * Handles all admin user management API calls
 */
class UsersService {
  private readonly baseUrl = "/user/users";

  /**
   * One page of users (with per-status totals across every page)
   */
  async getAll(filters: UserFilters = {}, signal?: AbortSignal): Promise<UsersPage> {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") params.append(key, String(value));
    });

    const response = await apiClient.get<UsersListResponse>(`${this.baseUrl}?${params.toString()}`, { signal });
    return { ...response.data.data, status_counts: response.data.meta?.status_counts };
  }

  async getById(id: number): Promise<AdminUser> {
    const response = await apiClient.get<ApiResponse<AdminUser>>(`${this.baseUrl}/${id}`);
    return response.data.data;
  }

  /** Create a new user (goes through change request) */
  async create(data: CreateUserDTO): Promise<{ message: string }> {
    const response = await apiClient.post<ApiResponse<{ message: string }>>(this.baseUrl, data);
    return response.data.data;
  }

  /** Update a user (goes through change request) */
  async update(id: number, data: UpdateUserDTO): Promise<{ message: string }> {
    const response = await apiClient.put<ApiResponse<{ message: string }>>(`${this.baseUrl}/${id}`, data);
    return response.data.data;
  }

  /** Request deletion of a user (goes through change request) */
  async delete(id: number): Promise<void> {
    await apiClient.delete(`${this.baseUrl}/${id}`);
  }

  async assignRole(userId: number, data: AssignRoleDTO): Promise<AdminUser> {
    const response = await apiClient.post<ApiResponse<AdminUser>>(`${this.baseUrl}/${userId}/roles`, data);
    return response.data.data;
  }

  async removeRole(userId: number, roleId: number): Promise<AdminUser> {
    const response = await apiClient.delete<ApiResponse<AdminUser>>(`${this.baseUrl}/${userId}/roles/${roleId}`);
    return response.data.data;
  }
}

// Export singleton instance
export const usersService = new UsersService();

/**
 * React Query Keys
 */
export const usersQueryKeys = {
  all: ["users"] as const,
  lists: () => [...usersQueryKeys.all, "list"] as const,
  list: (filters: UserFilters) => [...usersQueryKeys.lists(), filters] as const,
  details: () => [...usersQueryKeys.all, "detail"] as const,
  detail: (id: number) => [...usersQueryKeys.details(), id] as const,
};

/**
 * A submitted create/update/delete is a pending change request: refresh the request
 * lists, the pending badge, and the users list (its "pending" flags).
 */
function refreshAfterChangeRequest(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
  queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
  queryClient.invalidateQueries({ queryKey: usersQueryKeys.lists() });
}

/** Role assignments change the user, the roles' holder counts, and maybe your own access. */
function refreshAfterRoleChange(queryClient: QueryClient, updatedUser: AdminUser) {
  queryClient.setQueryData(usersQueryKeys.detail(updatedUser.id), updatedUser);
  queryClient.invalidateQueries({ queryKey: usersQueryKeys.lists() });
  queryClient.invalidateQueries({ queryKey: rolesQueryKeys.all });
  queryClient.invalidateQueries({ queryKey: ["auth"] });
}

/**
 * React Query Hooks
 */

// Paginated users; keeps the previous page on screen while the next one loads
export const useUsers = (filters: UserFilters = {}, enabled: boolean = true) => {
  return useQuery({
    queryKey: usersQueryKeys.list(filters),
    queryFn: ({ signal }) => usersService.getAll(filters, signal),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 2, // 2 minutes
    enabled,
  });
};

export const useUser = (id: number, enabled: boolean = true) => {
  return useQuery({
    queryKey: usersQueryKeys.detail(id),
    queryFn: () => usersService.getById(id),
    enabled: enabled && !!id,
  });
};

export const useCreateUser = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateUserDTO) => usersService.create(data),
    onSuccess: () => refreshAfterChangeRequest(queryClient),
  });
};

export const useUpdateUser = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateUserDTO }) => usersService.update(id, data),
    onSuccess: () => refreshAfterChangeRequest(queryClient),
  });
};

export const useDeleteUser = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => usersService.delete(id),
    onSuccess: () => refreshAfterChangeRequest(queryClient),
  });
};

export const useAssignUserRole = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, roleId }: { userId: number; roleId: number }) =>
      usersService.assignRole(userId, { role_id: roleId }),
    onSuccess: (updatedUser) => refreshAfterRoleChange(queryClient, updatedUser),
  });
};

export const useRemoveUserRole = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, roleId }: { userId: number; roleId: number }) => usersService.removeRole(userId, roleId),
    onSuccess: (updatedUser) => refreshAfterRoleChange(queryClient, updatedUser),
  });
};
