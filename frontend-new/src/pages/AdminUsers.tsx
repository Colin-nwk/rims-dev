import { useState } from "react";
import { toast } from "react-toastify";
import { Plus, RefreshCw, Download, Loader2, Users, UserCheck, UserX, Ban } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ListErrorState } from "@/components/ui/ListErrorState";
import { Pagination } from "@/components/ui/pagination";
import { UsersTable, UserFilters, UserFormModal, UserViewModal, UserDeleteModal, UserRoleModal } from "@/components/users";
import { useAuth } from "@/hooks/useAuthContext";
import { getErrorMessage } from "@/lib/api/errors";
import { PERMISSIONS } from "@/lib/permissions";
import { formatNumberWithCommas } from "@/lib/utils";
import {
  type AdminUser,
  type CreateUserDTO,
  type UpdateUserDTO,
  type UserFilters as IUserFilters,
  type UserStatus,
  useUsers,
  useCreateUser,
  useUpdateUser,
  useDeleteUser,
  useAssignUserRole,
  useRemoveUserRole,
} from "@/lib/api/users";
import type { ColumnMapping } from "@/lib/helpers/excel-export";

type SortField = NonNullable<IUserFilters["sort"]>;
type Modal = "form" | "view" | "delete" | "roles" | null;

const PER_PAGE_OPTIONS = [10, 25, 50, 100];

const EXPORT_COLUMNS: ColumnMapping[] = [
  { key: "id", columnName: "ID" },
  { key: "name", columnName: "Name" },
  { key: "email", columnName: "Email" },
  { key: "status", columnName: "Status" },
  { key: "email_verified_at", columnName: "Email Verified At" },
  { key: "created_at", columnName: "Created At" },
  { key: "updated_at", columnName: "Updated At" },
];

const STATUS_CARDS: Array<{ status: UserStatus; label: string; icon: typeof Users; color: string }> = [
  { status: "active", label: "Active", icon: UserCheck, color: "bg-emerald-50 text-emerald-700" },
  { status: "inactive", label: "Inactive", icon: UserX, color: "bg-slate-100 text-slate-600" },
  { status: "suspended", label: "Suspended", icon: Ban, color: "bg-amber-50 text-amber-700" },
];

const AdminUsers = () => {
  const { user: currentUser, hasPermission } = useAuth();
  const canCreate = hasPermission(PERMISSIONS.USER_CREATE);
  const canEdit = hasPermission(PERMISSIONS.USER_EDIT);
  const canDelete = hasPermission(PERMISSIONS.USER_DELETE);

  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [filters, setFilters] = useState<IUserFilters>({});
  const [sort, setSort] = useState<{ field: SortField; direction: "asc" | "desc" }>({ field: "created_at", direction: "desc" });
  const [isExporting, setIsExporting] = useState(false);
  const [openModal, setOpenModal] = useState<Modal>(null);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data, isLoading, isFetching, isError, error, refetch } = useUsers({
    search: filters.search,
    status: filters.status,
    page,
    per_page: perPage,
    sort: sort.field,
    sort_dir: sort.direction,
  });

  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const assignRole = useAssignUserRole();
  const removeRole = useRemoveUserRole();

  const open = (modal: Exclude<Modal, null>, user: AdminUser | null, edit = false) => {
    setSelectedUser(user);
    setIsEditMode(edit);
    setDeleteError(null);
    setOpenModal(modal);
  };
  const close = () => {
    setOpenModal(null);
    setSelectedUser(null);
    setIsEditMode(false);
  };

  const handleSort = (field: SortField) => {
    setSort((current) => ({ field, direction: current.field === field && current.direction === "asc" ? "desc" : "asc" }));
    setPage(1);
  };

  // Resolves when submitted; a rejection goes back to the form, which puts field errors on the fields.
  const handleFormSubmit = async (formData: CreateUserDTO | UpdateUserDTO) => {
    if (isEditMode && selectedUser) {
      await updateUser.mutateAsync({ id: selectedUser.id, data: formData as UpdateUserDTO });
      toast.success("Update request submitted. It takes effect after approval.");
    } else {
      await createUser.mutateAsync(formData as CreateUserDTO);
      toast.success("User creation request submitted. It takes effect after approval.");
    }
    close();
  };

  const handleConfirmDelete = () => {
    if (!selectedUser) return;
    setDeleteError(null);
    deleteUser.mutate(selectedUser.id, {
      onSuccess: () => {
        toast.success("Deletion request submitted. The user is removed after approval.");
        close();
      },
      onError: (err) => setDeleteError(getErrorMessage(err, "The deletion request could not be submitted.")),
    });
  };

  const handleAssignRole = async (userId: number, roleId: number) => {
    const updated = await assignRole.mutateAsync({ userId, roleId });
    setSelectedUser(updated);
    toast.success("Role assigned");
  };

  const handleRemoveRole = async (userId: number, roleId: number) => {
    const updated = await removeRole.mutateAsync({ userId, roleId });
    setSelectedUser(updated);
    toast.success("Role removed");
  };

  const handleExport = async () => {
    setIsExporting(true);
    try {
      // The Excel library is large: download it only when someone exports.
      const { fetchAllDataAndExport } = await import("@/lib/helpers/excel-export");
      const result = await fetchAllDataAndExport(
        "/user/users",
        "Admin_Users",
        { search: filters.search, status: filters.status, sort: sort.field, sort_dir: sort.direction },
        100,
        undefined,
        undefined,
        EXPORT_COLUMNS,
        undefined,
        EXPORT_COLUMNS.map((column) => column.key),
      );
      if (result.status) {
        toast.success("Admin users exported");
      } else {
        toast.error("The export could not be created. Please try again.");
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "The export could not be created. Please try again."));
    } finally {
      setIsExporting(false);
    }
  };

  const usersData = data?.data ?? [];
  const totalPages = data?.last_page ?? 1;
  const total = data?.total ?? 0;
  const counts = data?.status_counts;
  const allUsers = counts ? counts.active + counts.inactive + counts.suspended : total;
  const busyRefreshing = isFetching && !isLoading;

  return (
    <div className="mx-auto max-w-7xl">
      {/* Header */}
      <div className="mb-6">
        <div className="mb-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-3xl font-bold text-slate-800">Admin Users</h1>
            <p className="mt-1 text-slate-600">Manage admin accounts and their roles</p>
          </div>
          <div className={`grid w-full items-center gap-3 sm:w-max ${canCreate ? "grid-cols-3" : "grid-cols-2"}`}>
            <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button variant="outline" onClick={handleExport} disabled={total === 0 || isExporting}>
              {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              {isExporting ? "Exporting..." : "Export"}
            </Button>
            {canCreate ? (
              <Button onClick={() => open("form", null)}>
                <Plus className="mr-2 h-4 w-4" />
                Add User
              </Button>
            ) : null}
          </div>
        </div>

        {/* Status totals across every page (filtered by search only) */}
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="shrink-0 rounded-lg bg-blue-50 p-2.5 text-blue-700">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-2xl font-bold tabular-nums text-slate-900">{formatNumberWithCommas(allUsers)}</p>
              <p className="truncate text-xs text-slate-500">All users</p>
            </div>
          </div>
          {STATUS_CARDS.map(({ status, label, icon: Icon, color }) => (
            <button
              key={status}
              type="button"
              onClick={() => {
                setFilters((current) => ({ ...current, status: current.status === status ? undefined : status }));
                setPage(1);
              }}
              aria-pressed={filters.status === status}
              className={`flex min-w-0 items-center gap-3 rounded-lg border bg-white p-4 text-left shadow-sm transition-colors hover:border-ncos-green-300 ${filters.status === status ? "border-ncos-green-500 ring-1 ring-ncos-green-500" : "border-slate-200"}`}
              title={`Show ${label.toLowerCase()} users`}
            >
              <div className={`shrink-0 rounded-lg p-2.5 ${color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-2xl font-bold tabular-nums text-slate-900">{counts ? formatNumberWithCommas(counts[status]) : "—"}</p>
                <p className="truncate text-xs text-slate-500">{label}</p>
              </div>
            </button>
          ))}
        </div>

        {/* Stats bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <div className="whitespace-nowrap">
            Showing{" "}
            <span className="font-semibold text-slate-900">
              {formatNumberWithCommas(data?.from ?? 0)}–{formatNumberWithCommas(data?.to ?? 0)}
            </span>{" "}
            of <span className="font-semibold text-slate-900">{formatNumberWithCommas(total)}</span>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="perPage" className="whitespace-nowrap">
              Show:
            </label>
            <select
              id="perPage"
              value={perPage}
              onChange={(e) => {
                setPerPage(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm transition-colors focus:border-ncos-green-500 focus:ring-2 focus:ring-ncos-green-500"
            >
              {PER_PAGE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <span className="whitespace-nowrap">per page</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-6">
        <UserFilters
          filters={filters}
          onFiltersChange={(next) => {
            setFilters(next);
            setPage(1);
          }}
          onClear={() => {
            setFilters({});
            setPage(1);
          }}
        />
      </div>

      {/* Table */}
      <div className={`mb-4 transition-opacity ${busyRefreshing ? "opacity-60" : ""}`} aria-busy={isFetching}>
        {isError && !data ? (
          <ListErrorState error={error} onRetry={() => refetch()} isRetrying={isFetching} subject="admin users" />
        ) : (
          <UsersTable
            data={usersData}
            isLoading={isLoading}
            currentUserId={currentUser?.id}
            sortField={sort.field}
            sortDirection={sort.direction}
            onSort={handleSort}
            onView={(user) => open("view", user)}
            onEdit={canEdit ? (user) => open("form", user, true) : undefined}
            onDelete={canDelete ? (user) => open("delete", user) : undefined}
            onManageRoles={canEdit ? (user) => open("roles", user) : undefined}
          />
        )}
      </div>

      {!isLoading && totalPages > 1 && (
        <Pagination currentPage={data?.current_page ?? page} totalPages={totalPages} onPageChange={setPage} isLoading={isFetching} />
      )}

      <UserFormModal
        isOpen={openModal === "form"}
        onClose={close}
        onSubmit={handleFormSubmit}
        user={isEditMode ? selectedUser : null}
        isLoading={createUser.isPending || updateUser.isPending}
      />

      <UserViewModal
        isOpen={openModal === "view"}
        onClose={close}
        user={selectedUser}
        onEdit={canEdit ? (user) => open("form", user, true) : undefined}
        onManageRoles={canEdit && selectedUser?.id !== currentUser?.id ? (user) => open("roles", user) : undefined}
      />

      <UserDeleteModal
        isOpen={openModal === "delete"}
        onClose={close}
        onConfirm={handleConfirmDelete}
        user={selectedUser}
        isLoading={deleteUser.isPending}
        error={deleteError}
      />

      <UserRoleModal
        isOpen={openModal === "roles"}
        onClose={close}
        user={selectedUser}
        onAssignRole={handleAssignRole}
        onRemoveRole={handleRemoveRole}
        isAssigning={assignRole.isPending}
        isRemoving={removeRole.isPending}
      />
    </div>
  );
};

export default AdminUsers;
