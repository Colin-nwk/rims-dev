import { useMemo, useState } from "react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { ListErrorState } from "@/components/ui/ListErrorState";
import { SearchField } from "@/components/ui/SearchField";
import { RolesTable, RoleFormModal, PermissionsModal, DeleteRoleModal } from "@/components/roles";
import { useAuth } from "@/hooks/useAuthContext";
import { getErrorMessage } from "@/lib/api/errors";
import { PERMISSIONS } from "@/lib/permissions";
import {
  type Role,
  type CreateRoleFormData,
  getScopeDescription,
  useRoles,
  usePermissions,
  useCreateRole,
  useUpdateRole,
  useDeleteRole,
  useSyncPermissions,
} from "@/lib/api/roles";
import { RefreshCw, Plus, Shield, KeyRound } from "lucide-react";

type Modal = "form" | "permissions" | "delete" | null;

const RolesPermissions = () => {
  const { hasPermission, roles: myRoleSlugs } = useAuth();
  const canCreate = hasPermission(PERMISSIONS.ROLE_CREATE);
  const canEdit = hasPermission(PERMISSIONS.ROLE_EDIT);
  const canDelete = hasPermission(PERMISSIONS.ROLE_DELETE);

  const [searchTerm, setSearchTerm] = useState("");
  const [openModal, setOpenModal] = useState<Modal>(null);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data: roles = [], isLoading, isFetching, isError, error, refetch } = useRoles();
  const permissionsQuery = usePermissions();
  const permissions = permissionsQuery.data ?? [];

  const createRole = useCreateRole();
  const updateRole = useUpdateRole();
  const deleteRole = useDeleteRole();
  const syncPermissions = useSyncPermissions();

  // Only admins who hold a full-access role may create or edit one (the server checks too).
  const canGrantFullAccess = useMemo(
    () => roles.some((role) => role.scopeless && myRoleSlugs.includes(role.slug)),
    [roles, myRoleSlugs],
  );

  const filteredRoles = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return roles;
    return roles.filter(
      (role) =>
        role.name.toLowerCase().includes(term) ||
        role.slug.toLowerCase().includes(term) ||
        getScopeDescription(role).toLowerCase().includes(term),
    );
  }, [roles, searchTerm]);

  const open = (modal: Exclude<Modal, null>, role: Role | null) => {
    setSelectedRole(role);
    setDeleteError(null);
    setOpenModal(modal);
  };
  const close = () => {
    setOpenModal(null);
    setSelectedRole(null);
  };

  // Resolves when saved; a rejection goes back to the form for field errors.
  const handleFormSubmit = async (data: CreateRoleFormData) => {
    if (selectedRole) {
      const { slug: _immutableSlug, ...updatePayload } = data;
      void _immutableSlug;
      await updateRole.mutateAsync({ id: selectedRole.id, data: updatePayload });
      toast.success("Role updated");
    } else {
      await createRole.mutateAsync(data);
      toast.success("Role created. Now give it permissions.");
    }
    close();
  };

  const handlePermissionsSave = async (permissionIds: number[]) => {
    if (!selectedRole) return;
    await syncPermissions.mutateAsync({ roleId: selectedRole.id, data: { permissions: permissionIds } });
    toast.success("Permissions updated");
    close();
  };

  const handleDeleteConfirm = () => {
    if (!selectedRole) return;
    setDeleteError(null);
    deleteRole.mutate(selectedRole.id, {
      onSuccess: () => {
        toast.success("Role deleted");
        close();
      },
      onError: (err) => setDeleteError(getErrorMessage(err, "The role could not be deleted.")),
    });
  };

  return (
    <div className="mx-auto max-w-7xl">
      {/* Header */}
      <div className="mb-6 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-bold text-slate-800">Roles &amp; Permissions</h1>
          <p className="mt-1 text-slate-600">Configure system roles and what each one can do</p>
        </div>
        <div className={`grid w-full items-center gap-3 sm:w-max ${canCreate ? "grid-cols-2" : "grid-cols-1"}`}>
          <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {canCreate ? (
            <Button onClick={() => open("form", null)}>
              <Plus className="mr-2 h-4 w-4" />
              New Role
            </Button>
          ) : null}
        </div>
      </div>

      {/* Stats & search */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Shield className="h-4 w-4 text-ncos-green-600" />
            <span className="font-semibold text-slate-900">{roles.length}</span> role{roles.length !== 1 ? "s" : ""}
          </span>
          <span className="flex items-center gap-2 whitespace-nowrap">
            <KeyRound className="h-4 w-4 text-ncos-green-600" />
            {permissionsQuery.isError ? (
              <span className="text-red-600">Permissions could not be loaded</span>
            ) : (
              <>
                <span className="font-semibold text-slate-900">{permissions.length}</span> permission{permissions.length !== 1 ? "s" : ""} available
              </>
            )}
          </span>
        </div>
        <SearchField
          id="roles-search"
          className="w-full sm:w-72"
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Role, slug or place..."
        />
      </div>

      {/* Table */}
      <div className={`mb-4 transition-opacity ${isFetching && !isLoading ? "opacity-60" : ""}`} aria-busy={isFetching}>
        {isError && roles.length === 0 ? (
          <ListErrorState error={error} onRetry={() => refetch()} isRetrying={isFetching} subject="roles" />
        ) : (
          <RolesTable
            data={filteredRoles}
            isLoading={isLoading}
            onEdit={canEdit ? (role) => open("form", role) : undefined}
            onDelete={canDelete ? (role) => open("delete", role) : undefined}
            onManagePermissions={canEdit ? (role) => open("permissions", role) : undefined}
          />
        )}
      </div>

      {openModal === "form" ? (
        <RoleFormModal
          key={selectedRole?.id ?? "new"}
          isOpen
          onClose={close}
          role={selectedRole}
          onSubmit={handleFormSubmit}
          isLoading={createRole.isPending || updateRole.isPending}
          canGrantFullAccess={canGrantFullAccess}
        />
      ) : null}

      {openModal === "permissions" && selectedRole ? (
        <PermissionsModal
          key={selectedRole.id}
          isOpen
          onClose={close}
          role={selectedRole}
          permissions={permissions}
          permissionsState={{
            isLoading: permissionsQuery.isLoading,
            error: permissionsQuery.isError ? permissionsQuery.error : null,
            onRetry: () => permissionsQuery.refetch(),
          }}
          onSave={handlePermissionsSave}
          isLoading={syncPermissions.isPending}
        />
      ) : null}

      {openModal === "delete" && selectedRole ? (
        <DeleteRoleModal
          key={selectedRole.id}
          isOpen
          onClose={close}
          role={selectedRole}
          onConfirm={handleDeleteConfirm}
          isLoading={deleteRole.isPending}
          error={deleteError}
        />
      ) : null}
    </div>
  );
};

export default RolesPermissions;
