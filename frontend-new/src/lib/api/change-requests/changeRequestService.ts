import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { apiClient } from "../apiClient";
import { dashboardQueryKeys } from "../dashboard/dashboardService";
import type { ApiResponse, QueryOptions } from "../types";
import type {
  BulkActionResult,
  ChangeRequest,
  ChangeRequestActionResponse,
  ChangeRequestFilters,
  ChangeRequestListFlags,
  ChangeRequestListResponse,
  RejectRequestDTO,
} from "./types";

/**
 * Change Request Service
 * Handles all change request-related API calls
 */
class ChangeRequestService {
  private readonly baseUrl = "/change-requests";

  /**
   * Get paginated list of change requests with filters.
   * Boolean flags are sent as 1 so Laravel's boolean() reads them.
   */
  async getAll(
    options?: QueryOptions & ChangeRequestListFlags,
    filters?: ChangeRequestFilters,
    signal?: AbortSignal,
  ): Promise<ChangeRequestListResponse> {
    const { summary, with_counts, ...rest } = options ?? {};
    const params = {
      ...rest,
      ...filters,
      ...(summary ? { summary: 1 } : {}),
      ...(with_counts ? { with_counts: 1 } : {}),
    };
    const response = await apiClient.get<{
      data: ChangeRequestListResponse;
    }>(this.baseUrl, { params, signal });
    return response.data.data;
  }

  /**
   * One change request with the current record and display labels (for the detail/approve views)
   */
  async getById(id: number, signal?: AbortSignal): Promise<ChangeRequest> {
    const response = await apiClient.get<ApiResponse<ChangeRequest>>(
      `${this.baseUrl}/${id}`,
      { signal },
    );
    return response.data.data as ChangeRequest;
  }

  /**
   * Approve a change request
   */
  async approve(id: number): Promise<ApiResponse<ChangeRequestActionResponse>> {
    const response = await apiClient.post<
      ApiResponse<ChangeRequestActionResponse>
    >(`${this.baseUrl}/${id}/approve`);
    return response.data;
  }

  /**
   * Reject a change request with reason
   */
  async reject(
    id: number,
    data: RejectRequestDTO,
  ): Promise<ApiResponse<ChangeRequestActionResponse>> {
    const response = await apiClient.post<
      ApiResponse<ChangeRequestActionResponse>
    >(`${this.baseUrl}/${id}/reject`, data);
    return response.data;
  }

  /**
   * Approve several requests in one call; the result says which failed and why
   */
  async bulkApprove(ids: number[]): Promise<BulkActionResult> {
    const response = await apiClient.post<ApiResponse<BulkActionResult>>(
      `${this.baseUrl}/bulk-approve`,
      { ids },
    );
    return response.data.data as BulkActionResult;
  }

  /**
   * Reject several requests with one shared reason
   */
  async bulkReject(ids: number[], reason: string): Promise<BulkActionResult> {
    const response = await apiClient.post<ApiResponse<BulkActionResult>>(
      `${this.baseUrl}/bulk-reject`,
      { ids, reason },
    );
    return response.data.data as BulkActionResult;
  }
}

// Export singleton instance
export const changeRequestService = new ChangeRequestService();

/**
 * React Query Hooks
 */

// Query keys
export const changeRequestQueryKeys = {
  all: ["change-requests"] as const,
  lists: () => [...changeRequestQueryKeys.all, "list"] as const,
  list: (
    options?: QueryOptions & ChangeRequestListFlags,
    filters?: ChangeRequestFilters,
  ) => [...changeRequestQueryKeys.lists(), options, filters] as const,
  details: () => [...changeRequestQueryKeys.all, "detail"] as const,
  detail: (id: number) => [...changeRequestQueryKeys.details(), id] as const,
};

/**
 * Hook to fetch paginated change requests list
 */
export const useChangeRequests = (
  options?: QueryOptions & ChangeRequestListFlags,
  filters?: ChangeRequestFilters,
  queryOptions?: { enabled?: boolean; refetchInterval?: number },
) => {
  return useQuery({
    queryKey: changeRequestQueryKeys.list(options, filters),
    // The abort signal cancels a request that a newer search/filter/page replaced
    queryFn: ({ signal }) =>
      changeRequestService.getAll(options, filters, signal),
    staleTime: 1000 * 30, // 30 seconds - for responsive badge updates
    // Keep showing the previous page while the next one loads (no skeleton flash)
    placeholderData: keepPreviousData,
    refetchOnMount: true,
    // Approvals change under the user (other approvers), so refresh on return to the tab
    refetchOnWindowFocus: true,
    ...queryOptions,
  });
};

/** Whether a row already carries the current record and display labels (full list rows do; summary rows don't). */
export const hasChangeRequestDetails = (request: ChangeRequest): boolean =>
  request.data_ui !== undefined;

/**
 * Full details for one request, fetched only when the row passed in is a summary row.
 * Returns the row itself when it already has details.
 */
export const useChangeRequestDetail = (
  request: ChangeRequest | null,
  enabled = true,
) => {
  const needsFetch = !!request && !hasChangeRequestDetails(request);
  const query = useQuery({
    queryKey: changeRequestQueryKeys.detail(request?.id ?? 0),
    queryFn: ({ signal }) =>
      changeRequestService.getById(request!.id, signal),
    enabled: enabled && needsFetch,
    staleTime: 1000 * 30,
  });

  return {
    request: needsFetch ? (query.data ?? null) : request,
    isLoading: needsFetch && query.isPending,
    error: needsFetch ? query.error : null,
    refetch: query.refetch,
  };
};

/** After any decision: refresh visible change request lists and the pending badges. */
const invalidateAfterDecision = (queryClient: QueryClient) => {
  queryClient.invalidateQueries({ queryKey: changeRequestQueryKeys.all });
  queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all });
};

/**
 * Hook to approve a change request
 */
export const useApproveRequest = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => changeRequestService.approve(id),
    // Settled, not success: a "not pending" failure also means the list is out of date
    onSettled: () => invalidateAfterDecision(queryClient),
  });
};

/**
 * Hook to reject a change request
 */
export const useRejectRequest = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: RejectRequestDTO }) =>
      changeRequestService.reject(id, data),
    onSettled: () => invalidateAfterDecision(queryClient),
  });
};

/**
 * Hook to bulk approve multiple requests (one server call)
 */
export const useBulkApprove = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (ids: number[]) => changeRequestService.bulkApprove(ids),
    onSettled: () => invalidateAfterDecision(queryClient),
  });
};

/**
 * Hook to bulk reject multiple requests with one reason (one server call)
 */
export const useBulkReject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ ids, reason }: { ids: number[]; reason: string }) =>
      changeRequestService.bulkReject(ids, reason),
    onSettled: () => invalidateAfterDecision(queryClient),
  });
};
