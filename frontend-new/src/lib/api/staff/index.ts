/**
 * Staff module exports
 * Centralized export point for all staff-related code
 */

export {
  staffService,
  staffQueryKeys,
  useStaffList,
  useStaff,
  useStaffIDCard,
  useStaffPrintableIDCard,
  useCreateStaff,
  useUpdateStaff,
  useDeleteStaff,
  useAssignRole,
  useRemoveRole,
  useRoles,
  useChangePassword,
  useResetPassword,
} from "./staffService";

export * from "./types";
export * from "./schemas";
