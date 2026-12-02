import { apiClient } from "../apiClient";
import type { ApiResponse } from "../types";
import type {
  AdminLoginRequest,
  StaffLoginRequest,
  LoginResponse,
  User,
  ConfirmServiceNumberRequest,
  SessionResponse,
  ConfirmServiceNumberResponse,
  SetPasswordRequest,
  ForgotPasswordRequest,
  StaffForgotPasswordRequest,
  ResetPasswordRequest,
  StaffResetPasswordRequest,
} from "./types";

/**
 * Enhanced Authentication Service
 * Handles login, logout, token management, and user state
 * Improved from legacy with better type safety and Zod validation
 */
class AuthService {
  private readonly STORAGE_KEYS = {
    TOKEN: "auth_token",
    USER: "user",
    ROLES: "roles",
    PERMISSIONS: "permissions",
  } as const;

  /**
   * Admin login - authenticates admin user with email/password
   */
  async adminLogin(
    credentials: AdminLoginRequest,
  ): Promise<ApiResponse<LoginResponse>> {
    const response = await apiClient.post<ApiResponse<LoginResponse>>(
      "/user/login",
      credentials,
    );

    // Store auth data
    if (response.data.data) {
      this.storeAuthData(response.data.data);
    }

    return response.data;
  }

  /**
   * Staff login - authenticates staff user with service number/password
   */
  async staffLogin(
    credentials: StaffLoginRequest,
  ): Promise<ApiResponse<LoginResponse>> {
    const response = await apiClient.post<ApiResponse<LoginResponse>>(
      "/staff/login",
      credentials,
    );

    // Store auth data
    if (response.data.data) {
      this.storeAuthData(response.data.data);
    }

    return response.data;
  }

  /**
   * Fetch the current user, roles and permissions fresh from the server and
   * store them locally. The server is the source of truth, not localStorage.
   */
  async fetchSession(): Promise<SessionResponse> {
    const response =
      await apiClient.get<ApiResponse<SessionResponse>>("/auth/session");
    const session = response.data.data;

    // Ignore a late response that arrives after logout
    if (session && this.isAuthenticated()) {
      this.storeSession(session);
    }

    return session ?? this.getStoredSession();
  }

  /**
   * Session data as last stored in localStorage (used to seed the query)
   */
  getStoredSession(): SessionResponse {
    return {
      user: this.getUser() as User,
      roles: this.getRoles(),
      permissions: this.getPermissions(),
    };
  }

  /**
   * Logout - clear auth state and call logout endpoint
   */
  async logout(): Promise<void> {
    try {
      await apiClient.post("/logout");
    } finally {
      this.clearAuthData();
    }
  }

  /**
   * Confirm service number - Step 1: Verify service number, file number, and IPPIS exist
   */
  async confirmServiceNumber(
    data: ConfirmServiceNumberRequest,
  ): Promise<ApiResponse<ConfirmServiceNumberResponse>> {
    const response = await apiClient.post<ApiResponse<ConfirmServiceNumberResponse>>(
      "/staff/confirm",
      data,
    );
    return response.data;
  }

  /**
   * Set password - Step 2: Set password for newly registered staff
   * Note: We don't validate/store auth data here since user will be redirected to login
   */
  async setPassword(
    data: SetPasswordRequest,
  ): Promise<ApiResponse<{ message: string }>> {
    const response = await apiClient.post<ApiResponse<{ message: string }>>(
      "/staff/set-password",
      data,
    );
    return response.data;
  }

  /**
   * Forgot password - sends password reset link to user's email
   */
  async forgotPassword(
    data: ForgotPasswordRequest,
  ): Promise<ApiResponse<{ message: string }>> {
    const response = await apiClient.post<ApiResponse<{ message: string }>>(
      "/user/forgot-password",
      data,
    );
    return response.data;
  }

  /**
   * Staff forgot password - sends password reset link to staff member's email
   */
  async staffForgotPassword(
    data: StaffForgotPasswordRequest,
  ): Promise<ApiResponse<{ message: string }>> {
    const response = await apiClient.post<ApiResponse<{ message: string }>>(
      "/staff/forgot-password",
      data,
    );
    return response.data;
  }

  /**
   * Reset password - updates user's password with new password
   */
  async resetPassword(
    data: ResetPasswordRequest,
  ): Promise<ApiResponse<{ message: string }>> {
    const response = await apiClient.post<ApiResponse<{ message: string }>>(
      "/user/reset-password",
      data,
    );
    return response.data;
  }

  /**
   * Staff reset password - updates staff member's password with new password
   */
  async staffResetPassword(
    data: StaffResetPasswordRequest,
  ): Promise<ApiResponse<{ message: string }>> {
    const response = await apiClient.post<ApiResponse<{ message: string }>>(
      "/staff/reset-password",
      data,
    );
    return response.data;
  }

  /**
   * Get current user from localStorage
   */
  getUser(): User | null {
    try {
      const userStr = localStorage.getItem(this.STORAGE_KEYS.USER);
      return userStr ? JSON.parse(userStr) : null;
    } catch {
      return null;
    }
  }

  /**
   * Get user roles from localStorage
   */
  getRoles(): string[] {
    try {
      const rolesStr = localStorage.getItem(this.STORAGE_KEYS.ROLES);
      return rolesStr ? JSON.parse(rolesStr) : [];
    } catch {
      return [];
    }
  }

  /**
   * Get user permissions from localStorage
   */
  getPermissions(): string[] {
    try {
      const permsStr = localStorage.getItem(this.STORAGE_KEYS.PERMISSIONS);
      return permsStr ? JSON.parse(permsStr) : [];
    } catch {
      return [];
    }
  }

  /**
   * Get auth token from localStorage
   */
  getToken(): string | null {
    return localStorage.getItem(this.STORAGE_KEYS.TOKEN);
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return !!this.getToken();
  }

  /**
   * Check if user has specific permission
   */
  hasPermission(permission: string): boolean {
    return this.getPermissions().includes(permission);
  }

  /**
   * Check if user has any of the specified permissions
   */
  hasAnyPermission(permissions: string[]): boolean {
    const userPermissions = this.getPermissions();
    return permissions.some((p) => userPermissions.includes(p));
  }

  /**
   * Check if user has all of the specified permissions
   */
  hasAllPermissions(permissions: string[]): boolean {
    const userPermissions = this.getPermissions();
    return permissions.every((p) => userPermissions.includes(p));
  }

  /**
   * Check if user has specific role
   */
  hasRole(role: string): boolean {
    return this.getRoles().includes(role);
  }

  /**
   * Check if user has any of the specified roles
   */
  hasAnyRole(roles: string[]): boolean {
    const userRoles = this.getRoles();
    return roles.some((r) => userRoles.includes(r));
  }

  /**
   * Check if current user is staff
   */
  isStaff(): boolean {
    const user = this.getUser();
    return user ? "service_no" in user : false;
  }

  /**
   * Check if current user is admin
   */
  isAdmin(): boolean {
    const user = this.getUser();
    return user ? "name" in user && !("service_no" in user) : false;
  }

  /**
   * Store authentication data in localStorage
   */
  private storeAuthData(data: LoginResponse): void {
    localStorage.setItem(this.STORAGE_KEYS.TOKEN, data.access_token);
    localStorage.setItem(this.STORAGE_KEYS.USER, JSON.stringify(data.user));
    localStorage.setItem(this.STORAGE_KEYS.ROLES, JSON.stringify(data.roles));
    localStorage.setItem(
      this.STORAGE_KEYS.PERMISSIONS,
      JSON.stringify(data.permissions),
    );
  }

  private storeSession(session: SessionResponse): void {
    localStorage.setItem(this.STORAGE_KEYS.USER, JSON.stringify(session.user));
    localStorage.setItem(this.STORAGE_KEYS.ROLES, JSON.stringify(session.roles));
    localStorage.setItem(
      this.STORAGE_KEYS.PERMISSIONS,
      JSON.stringify(session.permissions),
    );
  }

  /**
   * Forget a session the server no longer accepts (expired token), without an API call.
   */
  clearExpiredSession(): void {
    this.clearAuthData();
  }

  /**
   * Clear all authentication data from localStorage
   */
  private clearAuthData(): void {
    Object.values(this.STORAGE_KEYS).forEach((key) => {
      localStorage.removeItem(key);
    });
  }
}

// Export singleton instance
export const authService = new AuthService();
