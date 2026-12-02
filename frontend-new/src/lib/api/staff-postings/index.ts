import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { staffPostingService } from "./staffPostingService";
import { changeRequestQueryKeys } from "../change-requests/changeRequestService";
import { staffQueryKeys } from "../staff/staffService";
import type { QueryOptions } from "../types";
import type {
  CompleteStaffPostingDTO,
  CreateStaffPostingDTO,
  StaffPostingFilters,
  UpdateStaffPostingDTO,
} from "./types";

export * from "./types";

export const staffPostingKeys = {
  all: ["staff-postings"] as const,
  lists: () => [...staffPostingKeys.all, "list"] as const,
  list: (filters?: StaffPostingFilters & QueryOptions) =>
    [...staffPostingKeys.lists(), filters] as const,
  details: () => [...staffPostingKeys.all, "detail"] as const,
  detail: (id: number) => [...staffPostingKeys.details(), id] as const,
  byStaff: (serviceNo: string) =>
    [...staffPostingKeys.all, "by-staff", serviceNo] as const,
};

/**
 * Hook to fetch one staff member's posting history
 */
export const useStaffPostingHistory = (serviceNo: string, enabled = true) => {
  return useQuery({
    queryKey: staffPostingKeys.byStaff(serviceNo),
    queryFn: () => staffPostingService.getByStaff(serviceNo),
    enabled: enabled && !!serviceNo,
    staleTime: 1000 * 60,
  });
};

/**
 * Hook to fetch paginated staff postings
 */
export const useStaffPostings = (
  options?: QueryOptions,
  filters?: StaffPostingFilters,
  queryOptions?: { enabled?: boolean },
) => {
  return useQuery({
    queryKey: staffPostingKeys.list({ ...options, ...filters }),
    // Passing the abort signal cancels a request that a newer filter/page/sort replaced
    queryFn: ({ signal }) =>
      staffPostingService.getAll(options, filters, signal),
    staleTime: 1000 * 60,
    // Keep showing the previous page while the next one loads
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    ...queryOptions,
  });
};

/**
 * Hook to fetch a single staff posting
 */
export const useStaffPosting = (id: number, enabled = true) => {
  return useQuery({
    queryKey: staffPostingKeys.detail(id),
    queryFn: () => staffPostingService.getById(id),
    enabled: enabled && !!id,
  });
};

/**
 * Hook to create a staff posting.
 * Only submits a change request: the postings list can't change until it is
 * approved, so just refresh the change-request queries.
 */
export const useCreateStaffPosting = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateStaffPostingDTO) =>
      staffPostingService.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
    },
  });
};

/**
 * Hook to update a staff posting (submits a change request; see create).
 */
export const useUpdateStaffPosting = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateStaffPostingDTO }) =>
      staffPostingService.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
    },
  });
};

/**
 * Hook to complete a staff posting
 */
export const useCompleteStaffPosting = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: CompleteStaffPostingDTO }) =>
      staffPostingService.complete(id, data),
    // Completing applies immediately and also updates the staff record.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: staffPostingKeys.all });
      queryClient.invalidateQueries({ queryKey: staffQueryKeys.all });
    },
  });
};

/**
 * Hook to delete a staff posting (submits a change request; see create).
 */
export const useDeleteStaffPosting = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => staffPostingService.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
    },
  });
};
