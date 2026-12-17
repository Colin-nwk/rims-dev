import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { staffDocumentService } from "./staffDocumentService";
import { changeRequestQueryKeys } from "../change-requests";
import { dashboardQueryKeys } from "../dashboard";
import type {
  CreateBulkStaffDocumentsDTO,
  CreateStaffDocumentDTO,
  RejectStaffDocumentDTO,
  StaffDocumentFilters,
  StaffDocumentListOptions,
  UpdateStaffDocumentDTO,
  UploadProgressCallback,
} from "./types";

export * from "./types";
export { staffDocumentService } from "./staffDocumentService";

export const staffDocumentKeys = {
  all: ["staff-documents"] as const,
  lists: () => [...staffDocumentKeys.all, "list"] as const,
  list: (filters?: StaffDocumentFilters & StaffDocumentListOptions) =>
    [...staffDocumentKeys.lists(), filters] as const,
  details: () => [...staffDocumentKeys.all, "detail"] as const,
  detail: (id: number) => [...staffDocumentKeys.details(), id] as const,
};

/** Paginated documents. Pass `with_counts: 1` to also get `status_counts` for the tabs. */
export const useStaffDocuments = (
  options?: StaffDocumentListOptions,
  filters?: StaffDocumentFilters,
  queryOptions?: { enabled?: boolean },
) => {
  return useQuery({
    queryKey: staffDocumentKeys.list({ ...options, ...filters }),
    // The abort signal cancels a request that a newer filter/page replaced
    queryFn: ({ signal }) =>
      staffDocumentService.getAll(options, filters, signal),
    // Keep showing the previous page while the next one loads
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    ...queryOptions,
  });
};

export const useStaffDocumentById = (id: number, enabled = true) => {
  return useQuery({
    queryKey: staffDocumentKeys.detail(id),
    queryFn: () => staffDocumentService.getById(id),
    enabled: enabled && !!id,
  });
};

export const useCreateStaffDocument = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      data,
      onProgress,
    }: {
      data: CreateStaffDocumentDTO;
      onProgress?: UploadProgressCallback;
    }) => staffDocumentService.create(data, onProgress),
    // Creates only open a change request; the list changes after approval
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
      queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
    },
  });
};

export const useUpdateStaffDocument = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      data,
      onProgress,
    }: {
      id: number;
      data: UpdateStaffDocumentDTO;
      onProgress?: UploadProgressCallback;
    }) => staffDocumentService.update(id, data, onProgress),
    // Updates only open a change request; the list changes after approval
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
      queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
    },
  });
};

export const useDeleteStaffDocument = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => staffDocumentService.delete(id),
    onSuccess: (_response, id) => {
      queryClient.invalidateQueries({ queryKey: staffDocumentKeys.lists() });
      queryClient.removeQueries({ queryKey: staffDocumentKeys.detail(id) });
    },
  });
};

export const useBulkCreateStaffDocuments = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      data,
      onProgress,
    }: {
      data: CreateBulkStaffDocumentsDTO;
      onProgress?: UploadProgressCallback;
    }) => staffDocumentService.bulkCreate(data, onProgress),
    // Bulk uploads only open change requests; the list changes after approval
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
      queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
    },
  });
};

export const useVerifyStaffDocument = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => staffDocumentService.verify(id),
    onSuccess: (_response, id) => {
      queryClient.invalidateQueries({ queryKey: staffDocumentKeys.lists() });
      queryClient.invalidateQueries({ queryKey: staffDocumentKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
      queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
    },
  });
};

export const useRejectStaffDocument = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: RejectStaffDocumentDTO }) =>
      staffDocumentService.reject(id, data),
    onSuccess: (_response, variables) => {
      queryClient.invalidateQueries({ queryKey: staffDocumentKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: staffDocumentKeys.detail(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
      queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
    },
  });
};

export const useViewStaffDocument = () => {
  return useMutation({
    mutationFn: (id: number) => staffDocumentService.view(id),
  });
};

export const useDownloadStaffDocument = () => {
  return useMutation({
    mutationFn: (id: number) => staffDocumentService.download(id),
  });
};
