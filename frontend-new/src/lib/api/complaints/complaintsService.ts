import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { apiClient } from "../apiClient";
import { getErrorStatus } from "../errors";
import type { ApiResponse, PaginatedResponse } from "../types";
import type {
  AddMessageDTO,
  AddMessageResult,
  Complaint,
  ComplaintFilters,
  ComplaintMessage,
  ComplaintStatus,
  ComplaintStatusCounts,
  ComplaintSummary,
  ComplaintUpdates,
  CreateComplaintDTO,
  UpdateStatusDTO,
  UpdateStatusResult,
} from "./types";

/** A page of tickets, with the number of tickets per status for the same filters. */
export type ComplaintListData = PaginatedResponse<ComplaintSummary> & {
  status_counts: ComplaintStatusCounts;
};

/** How often the open ticket asks for new messages, and how often the list and badge refresh. */
const OPEN_TICKET_POLL_MS = 4_000;
const OPEN_TICKET_BACKOFF_POLL_MS = 15_000;
const LIST_POLL_MS = 20_000;
/** The menu badge is on every page for every signed-in user: poll it far less often. */
const BADGE_POLL_MS = 120_000;

/**
 * Complaints Service
 * Handles all complaint-related API calls
 */
class ComplaintsService {
  private readonly baseUrl = "/complaints";

  /**
   * Get all complaints with optional filters
   */
  async getAll(
    filters: ComplaintFilters = {},
    page: number = 1,
    perPage: number = 15,
    signal?: AbortSignal,
  ): Promise<ComplaintListData> {
    const params = new URLSearchParams();

    if (filters.status) params.append("status", filters.status);
    if (filters.category) params.append("category", filters.category);
    if (filters.priority) params.append("priority", filters.priority);
    if (filters.mine) params.append("mine", "1");
    if (filters.search) params.append("search", filters.search);
    if (filters.created_from) params.append("created_from", filters.created_from);
    if (filters.created_to) params.append("created_to", filters.created_to);
    params.append("page", String(page));
    params.append("per_page", String(perPage));

    const response = await apiClient.get<ApiResponse<ComplaintListData>>(
      `${this.baseUrl}?${params.toString()}`,
      { signal },
    );
    return response.data.data;
  }

  /**
   * Get single complaint by ID
   */
  async getById(id: number, signal?: AbortSignal): Promise<Complaint> {
    const response = await apiClient.get<ApiResponse<Complaint>>(
      `${this.baseUrl}/${id}`,
      { signal },
    );
    return response.data.data;
  }

  /**
   * Messages newer than `afterId`, plus the ticket's current status.
   */
  async getUpdates(
    id: number,
    afterId: number,
    signal?: AbortSignal,
  ): Promise<ComplaintUpdates> {
    const response = await apiClient.get<ApiResponse<ComplaintUpdates>>(
      `${this.baseUrl}/${id}/messages`,
      { params: { after_id: afterId }, signal },
    );
    return response.data.data;
  }

  /**
   * Number of tickets with messages the user has not seen
   */
  async getUnreadCount(signal?: AbortSignal): Promise<number> {
    const response = await apiClient.get<ApiResponse<{ unread: number }>>(
      `${this.baseUrl}/unread-count`,
      { signal },
    );
    return response.data.data.unread;
  }

  /**
   * Record that the user has seen the ticket up to this message
   */
  async markRead(id: number, lastMessageId: number): Promise<void> {
    await apiClient.post(`${this.baseUrl}/${id}/read`, {
      last_message_id: lastMessageId,
    });
  }

  /**
   * Create a new complaint
   */
  async create(data: CreateComplaintDTO): Promise<Complaint> {
    const response = await apiClient.post<ApiResponse<Complaint>>(
      this.baseUrl,
      data,
    );
    return response.data.data;
  }

  /**
   * Update complaint status
   */
  async updateStatus(
    id: number,
    data: UpdateStatusDTO,
  ): Promise<UpdateStatusResult> {
    const response = await apiClient.patch<ApiResponse<UpdateStatusResult>>(
      `${this.baseUrl}/${id}/status`,
      data,
    );
    return response.data.data;
  }

  /**
   * Add message to complaint
   */
  async addMessage(id: number, data: AddMessageDTO): Promise<AddMessageResult> {
    const response = await apiClient.post<ApiResponse<AddMessageResult>>(
      `${this.baseUrl}/${id}/messages`,
      data,
    );
    return response.data.data;
  }

  /**
   * Delete a complaint
   */
  async delete(id: number): Promise<void> {
    await apiClient.delete(`${this.baseUrl}/${id}`);
  }
}

// Export singleton instance
export const complaintsService = new ComplaintsService();

/**
 * React Query Hooks
 */

// Query keys
export const complaintsQueryKeys = {
  all: ["complaints"] as const,
  lists: () => [...complaintsQueryKeys.all, "list"] as const,
  list: (filters: ComplaintFilters, page: number, perPage: number = 15) =>
    [...complaintsQueryKeys.lists(), filters, page, perPage] as const,
  details: () => [...complaintsQueryKeys.all, "detail"] as const,
  detail: (id: number) => [...complaintsQueryKeys.details(), id] as const,
  updates: (id: number | null) =>
    [...complaintsQueryKeys.all, "updates", id] as const,
  unread: () => [...complaintsQueryKeys.all, "unread-count"] as const,
};

/** The id of the newest message in a ticket (0 when it has none). */
export const getLastMessageId = (complaint?: Complaint | null): number =>
  complaint?.messages.reduce((newest, m) => Math.max(newest, m.id), 0) ?? 0;

/**
 * Adds messages and a newer status to the cached ticket, skipping messages it already holds
 * (a reply can arrive both from sending and from polling). Returns whether anything changed.
 */
function mergeIntoDetail(
  queryClient: QueryClient,
  id: number,
  patch: {
    messages?: ComplaintMessage[];
    status?: ComplaintStatus;
    updated_at?: string;
  },
): boolean {
  let changed = false;

  queryClient.setQueryData<Complaint>(
    complaintsQueryKeys.detail(id),
    (current) => {
      if (!current) return current;

      const known = new Set(current.messages.map((m) => m.id));
      const added = (patch.messages ?? []).filter((m) => !known.has(m.id));
      const status = patch.status ?? current.status;
      const updatedAt = patch.updated_at ?? current.updated_at;

      if (
        added.length === 0 &&
        status === current.status &&
        updatedAt === current.updated_at
      ) {
        return current;
      }

      changed = true;
      return {
        ...current,
        status,
        updated_at: updatedAt,
        messages: [...current.messages, ...added].sort((a, b) => a.id - b.id),
      };
    },
  );

  return changed;
}

/**
 * Hook to fetch paginated complaints. It keeps the previous page on screen while the next one
 * loads, and refreshes itself so new tickets and replies show up without a manual refresh.
 */
export const useComplaints = (
  filters: ComplaintFilters = {},
  page: number = 1,
  perPage: number = 15,
  enabled: boolean = true,
) => {
  return useQuery({
    queryKey: complaintsQueryKeys.list(filters, page, perPage),
    queryFn: ({ signal }) =>
      complaintsService.getAll(filters, page, perPage, signal),
    staleTime: 15_000,
    refetchInterval: LIST_POLL_MS,
    placeholderData: keepPreviousData,
    enabled,
  });
};

/**
 * Hook to fetch a single complaint with its thread. The row already in the list is shown at
 * once (without messages) while the thread loads.
 */
export const useComplaint = (id: number, enabled: boolean = true) => {
  const queryClient = useQueryClient();

  return useQuery<Complaint>({
    queryKey: complaintsQueryKeys.detail(id),
    queryFn: ({ signal }) => complaintsService.getById(id, signal),
    enabled: enabled && !!id,
    staleTime: 30_000,
    placeholderData: (): Complaint | undefined => {
      const lists = queryClient.getQueriesData<ComplaintListData>({
        queryKey: complaintsQueryKeys.lists(),
      });
      for (const [, list] of lists) {
        const row = list?.data.find((c) => c.id === id);
        if (row) return { ...row, messages: [] };
      }
      return undefined;
    },
  });
};

/**
 * Polls an open ticket for new messages and status changes and merges them into the cached
 * ticket. It checks every few seconds (only while the tab is visible), backs off after repeated
 * failures and stops when the ticket is gone or access was lost.
 */
export const useComplaintUpdates = (id: number | null, enabled: boolean) => {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: complaintsQueryKeys.updates(id),
    enabled: enabled && !!id,
    retry: false,
    gcTime: 0,
    refetchInterval: (query) => {
      const status = getErrorStatus(query.state.error);
      if (status === 403 || status === 404) return false;
      return query.state.fetchFailureCount >= 3
        ? OPEN_TICKET_BACKOFF_POLL_MS
        : OPEN_TICKET_POLL_MS;
    },
    queryFn: async ({ signal }) => {
      const ticketId = id as number;
      const cached = queryClient.getQueryData<Complaint>(
        complaintsQueryKeys.detail(ticketId),
      );
      const updates = await complaintsService.getUpdates(
        ticketId,
        getLastMessageId(cached),
        signal,
      );

      if (mergeIntoDetail(queryClient, ticketId, updates)) {
        // The list re-sorts and shows the new status without waiting for its own refresh
        queryClient.invalidateQueries({ queryKey: complaintsQueryKeys.lists() });
      }
      return updates;
    },
  });
};

/**
 * Number of tickets with unread messages, for the Help Desk menu badge.
 */
export const useHelpDeskUnread = (options?: { enabled?: boolean }) => {
  return useQuery({
    queryKey: complaintsQueryKeys.unread(),
    queryFn: ({ signal }) => complaintsService.getUnreadCount(signal),
    staleTime: 60_000,
    refetchInterval: BADGE_POLL_MS,
    refetchIntervalInBackground: false,
    ...options,
  });
};

/**
 * Loads a ticket ahead of the click (for hovering a row).
 */
export const usePrefetchComplaint = () => {
  const queryClient = useQueryClient();

  return (id: number) =>
    queryClient.prefetchQuery({
      queryKey: complaintsQueryKeys.detail(id),
      queryFn: ({ signal }) => complaintsService.getById(id, signal),
      staleTime: 30_000,
    });
};

/**
 * Hook to create a complaint
 */
export const useCreateComplaint = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateComplaintDTO) => complaintsService.create(data),
    onSuccess: (complaint) => {
      queryClient.setQueryData(complaintsQueryKeys.detail(complaint.id), complaint);
      queryClient.invalidateQueries({ queryKey: complaintsQueryKeys.lists() });
    },
  });
};

/**
 * Hook to update complaint status. The server records who did it as a system message, so the
 * request answers with that message and the new status.
 */
export const useUpdateStatus = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateStatusDTO }) =>
      complaintsService.updateStatus(id, data),
    onSuccess: (result, { id }) => {
      mergeIntoDetail(queryClient, id, {
        messages: result.message ? [result.message] : [],
        status: result.status,
        updated_at: result.updated_at,
      });
      queryClient.invalidateQueries({ queryKey: complaintsQueryKeys.lists() });
    },
  });
};

/**
 * Hook to add a message to a complaint. Only the new message comes back, and it is appended to
 * the thread already on screen.
 */
export const useAddMessage = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: AddMessageDTO }) =>
      complaintsService.addMessage(id, data),
    onSuccess: (result, { id }) => {
      mergeIntoDetail(queryClient, id, {
        messages: [result.message],
        status: result.status,
        updated_at: result.updated_at,
      });
      queryClient.invalidateQueries({ queryKey: complaintsQueryKeys.lists() });
    },
  });
};

/**
 * Hook to mark a ticket as read up to a message. The row stops showing as unread at once and
 * the menu badge is refreshed.
 */
export const useMarkComplaintRead = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, lastMessageId }: { id: number; lastMessageId: number }) =>
      complaintsService.markRead(id, lastMessageId),
    onSuccess: (_result, { id }) => {
      queryClient.setQueriesData<ComplaintListData>(
        { queryKey: complaintsQueryKeys.lists() },
        (list) =>
          list && {
            ...list,
            data: list.data.map((c) =>
              c.id === id ? { ...c, is_unread: false } : c,
            ),
          },
      );
      queryClient.invalidateQueries({ queryKey: complaintsQueryKeys.unread() });
    },
  });
};

/**
 * Hook to delete a complaint
 */
export const useDeleteComplaint = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => complaintsService.delete(id),
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: complaintsQueryKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: complaintsQueryKeys.lists() });
      queryClient.invalidateQueries({ queryKey: complaintsQueryKeys.unread() });
    },
  });
};
