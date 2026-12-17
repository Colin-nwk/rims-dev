import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../apiClient";
import type { ApiResponse } from "../types";
import type { DashboardStats } from "./types";

/**
 * Dashboard Service
 * Handles dashboard statistics fetching
 */
class DashboardService {
  /**
   * Get dashboard statistics
   */
  async getStats(): Promise<ApiResponse<DashboardStats>> {
    const response =
      await apiClient.get<ApiResponse<DashboardStats>>("/dashboard");
    return response.data;
  }
}

// Export singleton instance
export const dashboardService = new DashboardService();

/**
 * React Query Hooks
 */

// Query key for dashboard stats
export const dashboardQueryKeys = {
  all: ["dashboard"] as const,
  stats: () => [...dashboardQueryKeys.all, "stats"] as const,
};

/**
 * Hook to fetch dashboard statistics (admin dashboard only).
 * Not polled: the figures are cached on the server for a few minutes, and the
 * sidebar badge uses the change request counts instead.
 */
export const useDashboardStats = (options?: { enabled?: boolean }) => {
  return useQuery({
    queryKey: dashboardQueryKeys.stats(),
    queryFn: () => dashboardService.getStats(),
    staleTime: 1000 * 60, // 1 minute
    refetchOnWindowFocus: false,
    ...options,
  });
};
