import React from "react";
import {
  ChevronDown,
  ChevronsUpDown,
  ChevronUp,
  Clock,
  Edit,
  Eye,
  Shield,
  Trash2,
  UserCog,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  type AdminUser,
  type UserFilters,
  getUserInitials,
  getUserStatusColor,
} from "@/lib/api/users";

type SortField = NonNullable<UserFilters["sort"]>;

interface UsersTableProps {
  data: AdminUser[];
  isLoading?: boolean;
  currentUserId?: number;
  sortField?: SortField;
  sortDirection?: "asc" | "desc";
  onSort?: (field: SortField) => void;
  onView?: (user: AdminUser) => void;
  /** Omit a handler to hide that action (for example without the permission). */
  onEdit?: (user: AdminUser) => void;
  onDelete?: (user: AdminUser) => void;
  onManageRoles?: (user: AdminUser) => void;
}

const thClass =
  "px-4 py-3 text-xs font-medium tracking-wider text-left uppercase text-slate-700 whitespace-nowrap";
const tdClass = "px-4 py-3 whitespace-nowrap";
const iconButton =
  "p-1.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ncos-green-500";

const COLUMNS: Array<{ label: string; sortField?: SortField; className?: string }> = [
  { label: "User", sortField: "name" },
  { label: "Status", sortField: "status" },
  { label: "Roles" },
  { label: "Created", sortField: "created_at" },
  { label: "Actions", className: "text-right" },
];

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function SkeletonRows() {
  return (
    <tbody className="divide-y divide-slate-100">
      {[...Array(6)].map((_, rowIndex) => (
        <tr key={rowIndex} className="animate-pulse" style={{ animationDelay: `${rowIndex * 75}ms` }}>
          <td className={tdClass}>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 shrink-0 rounded-full bg-slate-200" />
              <div className="space-y-2">
                <div className="h-4 w-32 rounded bg-slate-200" />
                <div className="h-3 w-40 rounded bg-slate-100" />
              </div>
            </div>
          </td>
          <td className={tdClass}><div className="h-6 w-16 rounded-full bg-slate-100" /></td>
          <td className={tdClass}><div className="h-6 w-24 rounded-full bg-violet-50" /></td>
          <td className={tdClass}><div className="h-4 w-24 rounded bg-slate-200" /></td>
          <td className={tdClass}><div className="ml-auto h-7 w-28 rounded-lg bg-slate-100" /></td>
        </tr>
      ))}
    </tbody>
  );
}

export const UsersTable: React.FC<UsersTableProps> = ({
  data,
  isLoading = false,
  currentUserId,
  sortField,
  sortDirection = "desc",
  onSort,
  onView,
  onEdit,
  onDelete,
  onManageRoles,
}) => {
  if (!isLoading && data.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-12 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100">
            <UserCog className="h-8 w-8 text-slate-400" />
          </div>
          <div>
            <h3 className="mb-1 text-lg font-medium text-slate-900">No users found</h3>
            <p className="text-sm text-slate-500">Try adjusting your search or status filter</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              {COLUMNS.map((column) => {
                const active = column.sortField !== undefined && column.sortField === sortField;
                const sortable = Boolean(column.sortField && onSort);
                return (
                  <th
                    key={column.label}
                    scope="col"
                    className={cn(thClass, column.className)}
                    aria-sort={!sortable ? undefined : active ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => onSort?.(column.sortField!)}
                        className="inline-flex items-center gap-2 uppercase tracking-wider hover:text-ncos-green-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ncos-green-500"
                      >
                        {column.label}
                        <span className="text-slate-400">
                          {!active ? (
                            <ChevronsUpDown className="h-4 w-4" />
                          ) : sortDirection === "asc" ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </span>
                      </button>
                    ) : (
                      column.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          {isLoading ? (
            <SkeletonRows />
          ) : (
            <tbody className="divide-y divide-slate-100 text-sm">
              {data.map((user) => {
                const isCurrentUser = currentUserId === user.id;
                const roles = user.roles ?? [];
                return (
                  <tr key={user.id} className="transition-colors hover:bg-slate-50">
                    <td className={tdClass}>
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-ncos-green-500 to-ncos-green-700 text-sm font-semibold text-white">
                          {getUserInitials(user.name)}
                        </div>
                        <div>
                          <p className="flex items-center gap-2 font-medium text-slate-900">
                            {user.name}
                            {isCurrentUser ? (
                              <span className="rounded bg-ncos-green-100 px-1.5 py-0.5 text-xs font-medium text-ncos-green-700">You</span>
                            ) : null}
                          </p>
                          <p className="text-slate-500">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className={tdClass}>
                      <div className="flex items-center gap-2">
                        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize", getUserStatusColor(user.status))}>
                          {user.status}
                        </span>
                        {user.has_pending_change ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700"
                            title="A change to this account is waiting for approval"
                          >
                            <Clock className="h-3 w-3" />
                            Pending
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className={tdClass}>
                      {roles.length === 0 ? (
                        <span className="italic text-slate-400">No roles</span>
                      ) : (
                        <div className="flex gap-1" title={roles.map((role) => role.name).join(", ")}>
                          {roles.slice(0, 2).map((role) => (
                            <span key={role.id} className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-medium text-violet-800">
                              <Shield className="h-3 w-3" />
                              {role.name}
                            </span>
                          ))}
                          {roles.length > 2 ? (
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">+{roles.length - 2} more</span>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className={cn(tdClass, "text-slate-600")}>{dateFormat.format(new Date(user.created_at))}</td>
                    <td className={cn(tdClass, "text-right")}>
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => onView?.(user)} className={cn(iconButton, "text-slate-600 hover:bg-slate-100")} title="View details" aria-label={`View ${user.name}`}>
                          <Eye className="h-4 w-4" />
                        </button>
                        {onEdit ? (
                          <button type="button" onClick={() => onEdit(user)} className={cn(iconButton, "text-blue-600 hover:bg-blue-50")} title="Edit user" aria-label={`Edit ${user.name}`}>
                            <Edit className="h-4 w-4" />
                          </button>
                        ) : null}
                        {onManageRoles && !isCurrentUser ? (
                          <button type="button" onClick={() => onManageRoles(user)} className={cn(iconButton, "text-violet-600 hover:bg-violet-50")} title="Manage roles" aria-label={`Manage roles for ${user.name}`}>
                            <UserCog className="h-4 w-4" />
                          </button>
                        ) : null}
                        {onDelete && !isCurrentUser ? (
                          <button type="button" onClick={() => onDelete(user)} className={cn(iconButton, "text-red-600 hover:bg-red-50")} title="Delete user" aria-label={`Delete ${user.name}`}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          )}
        </table>
      </div>
    </div>
  );
};
