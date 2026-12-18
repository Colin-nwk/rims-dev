import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authService } from "@/lib/api/auth/authService";
import type {
  AdminLoginRequest,
  StaffLoginRequest,
  LoginResponse,
  User,
  SessionResponse,
  ConfirmServiceNumberRequest,
  ConfirmServiceNumberResponse,
  SetPasswordRequest,
} from "@/lib/api/auth/types";
import { getDisplayName, getUserInitials } from "@/lib/api/auth/types";
import type { ApiResponse, ApiError } from "@/lib/api/types";

const AUTH_QUERY_KEY = "auth";

const SESSION_REFRESH_MS = 1000 * 60 * 10; // 10 minutes
/**
 * How long a fetched session counts as fresh. Every page and guard reads the session, so with
 * no fresh period each mount and each window focus sent its own request (bursts of 4-6).
 * A permission change still shows at once: a 403 invalidates the session.
 */
const SESSION_FRESH_MS = 1000 * 60; // 1 minute

/**
 * Current user, roles and permissions, read fresh from the server.
 * localStorage only seeds the first render (no flash); the query refetches when it is more
 * than a minute old on mount, window focus or reconnect, every few minutes while the tab is
 * visible, and is invalidated on 403.
 */
export function useAuthSession() {
  const isAuthenticated = authService.isAuthenticated();

  return useQuery<SessionResponse, ApiError>({
    queryKey: [AUTH_QUERY_KEY, "session"],
    queryFn: () => authService.fetchSession(),
    enabled: isAuthenticated,
    initialData: () =>
      isAuthenticated && authService.getUser()
        ? authService.getStoredSession()
        : undefined,
    initialDataUpdatedAt: 0,
    retry: false,
    staleTime: SESSION_FRESH_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: SESSION_REFRESH_MS,
    refetchIntervalInBackground: false,
  });
}

/**
 * Hook for getting current authenticated user
 * Only runs if user is authenticated
 */
export function useAuthUser() {
  const { data, isLoading, ...rest } = useAuthSession();
  return { ...rest, isLoading, data: (data?.user ?? null) as User | null };
}

/**
 * Hook for admin login mutation
 * Invalidates auth queries on success
 */
export function useAdminLogin() {
  const queryClient = useQueryClient();

  return useMutation<ApiResponse<LoginResponse>, ApiError, AdminLoginRequest>({
    mutationFn: (credentials) => authService.adminLogin(credentials),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [AUTH_QUERY_KEY] });
    },
  });
}

/**
 * Hook for staff login mutation
 * Invalidates auth queries on success
 */
export function useStaffLogin() {
  const queryClient = useQueryClient();

  return useMutation<ApiResponse<LoginResponse>, ApiError, StaffLoginRequest>({
    mutationFn: (credentials) => authService.staffLogin(credentials),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [AUTH_QUERY_KEY] });
    },
  });
}

/**
 * Hook for logout mutation
 * Clears all query cache on success
 */
export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation<void, ApiError>({
    mutationFn: () => authService.logout(),
    onSuccess: () => {
      queryClient.clear();
    },
  });
}

/**
 * Hook for confirming service number (Step 1)
 * Verifies service number, file number, and IPPIS exist in database
 */
export function useConfirmServiceNumber() {
  return useMutation<ApiResponse<ConfirmServiceNumberResponse>, ApiError, ConfirmServiceNumberRequest>({
    mutationFn: (data) => authService.confirmServiceNumber(data),
  });
}

/**
 * Hook for set password mutation (Step 2)
 * Sets password for newly registered staff
 * User will be redirected to login page after success
 */
export function useSetPassword() {
  return useMutation<ApiResponse<{ message: string }>, ApiError, SetPasswordRequest>({
    mutationFn: (data) => authService.setPassword(data),
  });
}

/**
 * Hook for getting user permissions
 * Only runs if user is authenticated
 */
export function usePermissions() {
  const { data } = useAuthSession();
  return { data: data?.permissions ?? [] };
}

/**
 * Hook for getting user roles
 * Only runs if user is authenticated
 */
export function useRoles() {
  const { data } = useAuthSession();
  return { data: data?.roles ?? [] };
}

/**
 * Hook to check if user has specific permission
 */
export function useHasPermission(permission: string): boolean {
  const { data: permissions = [] } = usePermissions();
  return permissions.includes(permission);
}

/**
 * Hook to check if user has any of the specified permissions
 */
export function useHasAnyPermission(permissions: string[]): boolean {
  const { data: userPermissions = [] } = usePermissions();
  return permissions.some((p) => userPermissions.includes(p));
}

/**
 * Hook to check if user has specific role
 */
export function useHasRole(role: string): boolean {
  const { data: roles = [] } = useRoles();
  return roles.includes(role);
}

/**
 * Hook to check if user has any of the specified roles
 */
export function useHasAnyRole(roles: string[]): boolean {
  const { data: userRoles = [] } = useRoles();
  return roles.some((r) => userRoles.includes(r));
}

/**
 * Hook to check if current user is staff
 */
export function useIsStaff(): boolean {
  const { data: user } = useAuthUser();
  return user ? "service_no" in user : false;
}

/**
 * Hook to check if current user is admin
 */
export function useIsAdmin(): boolean {
  const { data: user } = useAuthUser();
  return user ? "name" in user && !("service_no" in user) : false;
}

/**
 * Enhanced hook for user profile with computed values
 * Returns formatted display name, initials, and role information
 */
export function useUserProfile() {
  const { data: user, isLoading } = useAuthUser();

  const displayName = getDisplayName(user);
  const initials = getUserInitials(user);

  return {
    user,
    isLoading,
    displayName,
    initials,
    email: user?.email,
    isStaff: user ? "service_no" in user : false,
    isAdmin: user ? "name" in user && !("service_no" in user) : false,
  };
}
