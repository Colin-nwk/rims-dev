import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { authService } from "@/lib/api/auth/authService";
import { useAuthSession } from "@/hooks/useAuth";
import {
  PERMISSIONS_STALE_EVENT,
  SESSION_EXPIRED_EVENT,
} from "@/lib/api/apiClient";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/routes/constants";
import { AuthContext } from "./context";
import type { AuthContextType } from "./types";

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const { data: session, isLoading } = useAuthSession();
  const user = session?.user;

  // Derived from the session data itself: React Query keeps the same `user`
  // object when only permissions change, so memoising on `user` would go stale.
  const permissions = useMemo(() => session?.permissions ?? [], [session]);
  const roles = useMemo(() => session?.roles ?? [], [session]);

  // A 403 usually means our permissions changed: reload them from the server
  useEffect(() => {
    const refresh = () =>
      queryClient.invalidateQueries({ queryKey: ["auth"] });
    window.addEventListener(PERMISSIONS_STALE_EVENT, refresh);
    return () => window.removeEventListener(PERMISSIONS_STALE_EVENT, refresh);
  }, [queryClient]);

  // A 401 on a signed-in request means the session expired: ask the user to sign
  // in again instead of redirecting straight away, so unsaved work isn't lost.
  const [isSessionExpired, setIsSessionExpired] = useState(false);
  useEffect(() => {
    const onExpired = () => setIsSessionExpired(true);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const hasPermission = useCallback(
    (permission: string) => permissions.includes(permission),
    [permissions],
  );

  const hasAnyPermission = useCallback(
    (perms: string[]) => perms.some((p) => permissions.includes(p)),
    [permissions],
  );

  const hasAllPermissions = useCallback(
    (perms: string[]) => perms.every((p) => permissions.includes(p)),
    [permissions],
  );

  const hasRole = useCallback((role: string) => roles.includes(role), [roles]);

  const hasAnyRole = useCallback(
    (r: string[]) => r.some((role) => roles.includes(role)),
    [roles],
  );

  const logout = useCallback(async () => {
    await authService.logout();
    queryClient.clear();
  }, [queryClient]);

  const isAuthenticated = authService.isAuthenticated();
  const isStaff = user ? "service_no" in user : false;
  const isAdmin = user ? "name" in user && !("service_no" in user) : false;

  const value = useMemo<AuthContextType>(
    () => ({
      user: user ?? null,
      isLoading,
      isAuthenticated,
      isStaff,
      isAdmin,
      permissions,
      roles,
      hasPermission,
      hasAnyPermission,
      hasAllPermissions,
      hasRole,
      hasAnyRole,
      logout,
    }),
    [
      user,
      isLoading,
      isAuthenticated,
      isStaff,
      isAdmin,
      permissions,
      roles,
      hasPermission,
      hasAnyPermission,
      hasAllPermissions,
      hasRole,
      hasAnyRole,
      logout,
    ],
  );

  const signInAgain = () => {
    const loginRoute = isStaff ? ROUTES.STAFF_LOGIN : ROUTES.ADMIN_LOGIN;
    authService.clearExpiredSession();
    queryClient.clear();
    window.location.href = loginRoute;
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
      <Modal
        isOpen={isSessionExpired}
        onClose={() => setIsSessionExpired(false)}
        title="Your session has expired"
        size="sm"
      >
        <p className="text-sm text-slate-600">
          For your security you have been signed out. Sign in again to continue;
          you will be brought back to this page. Anything you have not saved on
          this page will not be kept, so copy it first if you need it.
        </p>
        <ModalFooter>
          <Button variant="outline" onClick={() => setIsSessionExpired(false)}>
            Stay on this page
          </Button>
          <Button onClick={signInAgain}>Sign in again</Button>
        </ModalFooter>
      </Modal>
    </AuthContext.Provider>
  );
}
