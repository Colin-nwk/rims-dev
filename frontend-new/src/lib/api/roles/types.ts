/**
 * Roles & Permissions API Types
 * Matching backend Role and Permission model structures
 */

// Prison reference (for scope)
export interface Prison {
  id: number;
  name: string;
  state_id?: number;
}

// State reference (for scope)
export interface State {
  id: number;
  name: string;
  zone_id?: number;
}

// Zone reference (for scope)
export interface Zone {
  id: number;
  name: string;
}

// Permission Model
export interface Permission {
  id: number;
  name: string;
  description: string | null;
  group: string | null;
  created_at?: string;
  updated_at?: string;
}

// Role Model with relations
export interface Role {
  id: number;
  name: string;
  slug: string;
  prison_id: number | null;
  state_id: number | null;
  zone_id: number | null;
  scopeless: boolean;
  permissions: Permission[];
  prison?: Prison | null;
  state?: State | null;
  zone?: Zone | null;
  /** Admin accounts holding the role. */
  users_count?: number;
  /** Staff accounts holding the role. */
  staff_count?: number;
  created_at?: string;
  updated_at?: string;
}

export const SUPER_ADMIN_SLUG = "super-admin";

/** Everyone who loses access when the role is deleted. */
export function roleHolderCount(role: Role): number {
  return (role.users_count ?? 0) + (role.staff_count ?? 0);
}

// Create Role DTO
export interface CreateRoleDTO {
  name: string;
  slug: string;
  prison_id?: number | null;
  state_id?: number | null;
  zone_id?: number | null;
  scopeless?: boolean;
  permissions?: number[];
}

// Update Role DTO (slug is immutable after create)
export interface UpdateRoleDTO {
  name?: string;
  prison_id?: number | null;
  state_id?: number | null;
  zone_id?: number | null;
  scopeless?: boolean;
  permissions?: number[];
}

// Sync Permissions DTO
export interface SyncPermissionsDTO {
  permissions: number[];
}

// Attach/Detach Permission DTO
export interface PermissionActionDTO {
  permission_id: number;
}

// Grouped permissions for UI display
export interface PermissionGroup {
  group: string;
  permissions: Permission[];
}

// Helper to group permissions by their group field
export function groupPermissions(permissions: Permission[]): PermissionGroup[] {
  const grouped = permissions.reduce(
    (acc, perm) => {
      const groupName = perm.group || "Other";
      if (!acc[groupName]) {
        acc[groupName] = [];
      }
      acc[groupName].push(perm);
      return acc;
    },
    {} as Record<string, Permission[]>,
  );

  return Object.entries(grouped)
    .map(([group, perms]) => ({
      group,
      permissions: perms.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.group.localeCompare(b.group));
}

// Helper to get scope description
export function getScopeDescription(role: Role): string {
  if (role.scopeless) {
    return "Full Access (Scopeless)";
  }
  // Only the most specific level is stored (the backend clears the wider ones).
  if (role.prison) return `Custodial Center: ${role.prison.name}`;
  if (role.state) return `State: ${role.state.name}`;
  if (role.zone) return `Zone: ${role.zone.name}`;
  return "Own records only";
}

// Helper to generate slug from name
export function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}
