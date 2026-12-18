import { MutationCache, QueryClient } from "@tanstack/react-query";

/**
 * Almost every save in this app submits a change request (staff, documents, qualifications,
 * postings, users). After any successful save, refresh the change-request lists and the
 * pending badges, so they don't wait for their next poll to show the new request.
 * Literal keys (not imported) avoid an import cycle with the services.
 */
const CHANGE_REQUEST_KEYS = [["change-requests"], ["dashboard"]];

export const queryClient: QueryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSuccess: () => {
      for (const queryKey of CHANGE_REQUEST_KEYS) {
        queryClient.invalidateQueries({ queryKey });
      }
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      gcTime: 1000 * 60 * 30, // 30 minutes (previously cacheTime)
      retry: (failureCount, error) => {
        // Don't retry on 4xx errors
        if (error && typeof error === "object" && "status" in error) {
          const status = (error as { status: number }).status;
          if (status >= 400 && status < 500) return false;
        }
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: false,
    },
  },
});
