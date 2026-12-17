import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  staffEducationService,
  type StaffEducationPaginatedResponse,
} from "./staffEducationService";
import { changeRequestQueryKeys } from "../change-requests/changeRequestService";
import type { QueryOptions } from "../types";
import type {
  CreateStaffEducationDTO,
  StaffEducationFilters,
  UpdateStaffEducationDTO,
  UploadProgressHandler,
} from "./types";

// Export types
export * from "./types";
export type { StaffEducationPaginatedResponse };

// Query keys
export const staffEducationKeys = {
  all: ["staff-education"] as const,
  lists: () => [...staffEducationKeys.all, "list"] as const,
  list: (filters?: StaffEducationFilters & QueryOptions) =>
    [...staffEducationKeys.lists(), filters] as const,
  details: () => [...staffEducationKeys.all, "detail"] as const,
  detail: (id: number) => [...staffEducationKeys.details(), id] as const,
};

/**
 * Hook to fetch paginated list of staff education records
 */
export const useStaffEducation = (
  options?: QueryOptions,
  filters?: StaffEducationFilters,
) => {
  return useQuery({
    queryKey: staffEducationKeys.list({ ...options, ...filters }),
    // The abort signal cancels a request that a newer filter/page/sort replaced
    queryFn: ({ signal }) =>
      staffEducationService.getAll(options, filters, signal),
    // Keep showing the previous page while the next one loads (no skeleton flash)
    placeholderData: keepPreviousData,
    // Create/update go through approval, so the list rarely changes under the user
    refetchOnWindowFocus: false,
  });
};

/**
 * Hook to fetch single education record by ID
 */
export const useStaffEducationById = (id: number, enabled = true) => {
  return useQuery({
    queryKey: staffEducationKeys.detail(id),
    queryFn: () => staffEducationService.getById(id),
    enabled: enabled && !!id,
  });
};

export interface CreateStaffEducationVariables {
  data: CreateStaffEducationDTO;
  onUploadProgress?: UploadProgressHandler;
}

export interface UpdateStaffEducationVariables {
  id: number;
  data: UpdateStaffEducationDTO;
  onUploadProgress?: UploadProgressHandler;
}

/**
 * Hook to create new education record.
 * Creating only files a pending change request, so the list itself does not change.
 */
export const useCreateStaffEducation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ data, onUploadProgress }: CreateStaffEducationVariables) =>
      staffEducationService.create(data, { onUploadProgress }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
    },
  });
};

/**
 * Hook to update education record.
 * Updating only files a pending change request, so the list itself does not change.
 */
export const useUpdateStaffEducation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data, onUploadProgress }: UpdateStaffEducationVariables) =>
      staffEducationService.update(id, data, { onUploadProgress }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
    },
  });
};

/**
 * Hook to delete education record (takes effect immediately)
 */
export const useDeleteStaffEducation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => staffEducationService.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: staffEducationKeys.lists() });
    },
  });
};
