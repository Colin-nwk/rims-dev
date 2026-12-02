import { z } from "zod";

/**
 * Roles & Permissions Validation Schemas
 * Used with Formik for form validation
 */

// Slug pattern - lowercase letters, numbers, and hyphens (same as the backend)
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Role fields shared by the create and edit forms
const roleFieldsSchema = z.object({
  name: z
    .string({ error: "Role name is required" })
    .min(1, "Role name is required")
    .min(2, "Role name must be at least 2 characters")
    .max(255, "Role name must be less than 255 characters"),
  slug: z
    .string({ error: "Slug is required" })
    .min(1, "Slug is required")
    .max(255, "Slug must be less than 255 characters")
    .regex(slugPattern, "Use lowercase letters, numbers and single hyphens only (for example finance-admin)"),
  prison_id: z.number().int().positive().nullable().optional(),
  state_id: z.number().int().positive().nullable().optional(),
  zone_id: z.number().int().positive().nullable().optional(),
  scopeless: z.boolean().optional().default(false),
  permissions: z.array(z.number().int().positive()).optional().default([]),
});

// Create Role Schema
export const createRoleSchema = roleFieldsSchema;

export type CreateRoleFormData = z.infer<typeof createRoleSchema>;

/** Edit role in UI: slug is immutable after create */
export const editRoleFormSchema = roleFieldsSchema.omit({ slug: true });

export type EditRoleFormData = z.infer<typeof editRoleFormSchema>;

// Update Role Schema (API payload; slug is not accepted on update)
export const updateRoleSchema = z.object({
  name: z
    .string({ error: "Role name is required" })
    .min(2, "Role name must be at least 2 characters")
    .max(255, "Role name must be less than 255 characters")
    .optional(),
  prison_id: z.number().int().positive().nullable().optional(),
  state_id: z.number().int().positive().nullable().optional(),
  zone_id: z.number().int().positive().nullable().optional(),
  scopeless: z.boolean().optional(),
  permissions: z.array(z.number().int().positive()).optional(),
});

export type UpdateRoleFormData = z.infer<typeof updateRoleSchema>;

// Permission Sync Schema (an empty list removes every permission)
export const syncPermissionsSchema = z.object({
  permissions: z.array(z.number().int().positive()),
});

export type SyncPermissionsFormData = z.infer<typeof syncPermissionsSchema>;

// Permission Action Schema (attach/detach)
export const permissionActionSchema = z.object({
  permission_id: z.number().int().positive("Please select a valid permission"),
});

export type PermissionActionFormData = z.infer<typeof permissionActionSchema>;
