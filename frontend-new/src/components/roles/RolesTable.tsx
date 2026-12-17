import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronsUpDown, ChevronUp, Edit, Globe, Lock, MapPin, Shield, Trash2, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { type Role, SUPER_ADMIN_SLUG, getScopeDescription, roleHolderCount } from "@/lib/api/roles";

interface RolesTableProps {
  data: Role[];
  isLoading?: boolean;
  /** Omit a handler to hide that action (for example without the permission). */
  onEdit?: (role: Role) => void;
  onDelete?: (role: Role) => void;
  onManagePermissions?: (role: Role) => void;
}

type SortKey = "name" | "holders";

const thClass = "px-4 py-3 text-xs font-medium tracking-wider text-left uppercase text-slate-700 whitespace-nowrap";
const tdClass = "px-4 py-3 whitespace-nowrap";
const iconButton = "p-1.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ncos-green-500";

function SortIcon({ active, direction }: { active: boolean; direction: "asc" | "desc" }) {
  if (!active) return <ChevronsUpDown className="h-4 w-4" />;
  return direction === "asc" ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />;
}

export const RolesTable: React.FC<RolesTableProps> = ({ data, isLoading = false, onEdit, onDelete, onManagePermissions }) => {
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>({ key: "name", direction: "asc" });

  // All roles are on one page, so sorting here covers the whole list.
  const rows = useMemo(() => {
    const sorted = [...data].sort((left, right) =>
      sort.key === "name" ? left.name.localeCompare(right.name) : roleHolderCount(left) - roleHolderCount(right),
    );
    return sort.direction === "asc" ? sorted : sorted.reverse();
  }, [data, sort]);

  const toggleSort = (key: SortKey) =>
    setSort((current) => ({ key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc" }));

  const sortHeader = (key: SortKey, label: string) => (
    <th scope="col" className={thClass} aria-sort={sort.key === key ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => toggleSort(key)} className="inline-flex items-center gap-2 uppercase tracking-wider hover:text-ncos-green-700">
        {label}
        <span className="text-slate-400">
          <SortIcon active={sort.key === key} direction={sort.direction} />
        </span>
      </button>
    </th>
  );

  if (!isLoading && data.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-12 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100">
            <Shield className="h-8 w-8 text-slate-400" />
          </div>
          <div>
            <h3 className="mb-1 text-lg font-medium text-slate-900">No roles found</h3>
            <p className="text-sm text-slate-500">Try a different search, or create a role</p>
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
              {sortHeader("name", "Role")}
              <th scope="col" className={thClass}>Scope</th>
              {sortHeader("holders", "Holders")}
              <th scope="col" className={thClass}>Permissions</th>
              <th scope="col" className={cn(thClass, "text-right")}>Actions</th>
            </tr>
          </thead>
          {isLoading ? (
            <tbody className="divide-y divide-slate-100">
              {[...Array(5)].map((_, rowIndex) => (
                <tr key={rowIndex} className="animate-pulse" style={{ animationDelay: `${rowIndex * 75}ms` }}>
                  <td className={tdClass}>
                    <div className="space-y-2">
                      <div className="h-4 w-32 rounded bg-slate-200" />
                      <div className="h-3 w-24 rounded bg-slate-100" />
                    </div>
                  </td>
                  <td className={tdClass}><div className="h-6 w-28 rounded-full bg-purple-100/70" /></td>
                  <td className={tdClass}><div className="h-4 w-10 rounded bg-slate-200" /></td>
                  <td className={tdClass}><div className="h-5 w-40 rounded-full bg-slate-100" /></td>
                  <td className={tdClass}><div className="ml-auto h-7 w-24 rounded-lg bg-slate-100" /></td>
                </tr>
              ))}
            </tbody>
          ) : (
            <tbody className="divide-y divide-slate-100 text-sm">
              {rows.map((role) => {
                const isSystemRole = role.slug === SUPER_ADMIN_SLUG;
                const permissions = role.permissions ?? [];
                const holders = roleHolderCount(role);
                return (
                  <tr key={role.id} className="transition-colors hover:bg-slate-50">
                    <td className={tdClass}>
                      <div className="flex flex-col gap-1">
                        <span className="flex items-center gap-2 font-semibold text-slate-900">
                          {role.name}
                          {isSystemRole ? (
                            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600" title="Managed by the system">
                              <Lock className="h-3 w-3" />
                              System
                            </span>
                          ) : null}
                        </span>
                        <span className="font-mono text-xs text-slate-500">{role.slug}</span>
                      </div>
                    </td>
                    <td className={tdClass}>
                      {role.scopeless ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-medium text-purple-800">
                          <Globe className="h-3 w-3" />
                          Full Access
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-slate-600" title={getScopeDescription(role)}>
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="max-w-[220px] truncate">{getScopeDescription(role)}</span>
                        </span>
                      )}
                    </td>
                    <td className={tdClass}>
                      <span className="inline-flex items-center gap-1.5 text-slate-700" title={`${role.users_count ?? 0} admin, ${role.staff_count ?? 0} staff`}>
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        {holders}
                      </span>
                    </td>
                    <td className={tdClass}>
                      {permissions.length === 0 ? (
                        <span className="text-xs italic text-slate-400">No permissions</span>
                      ) : (
                        <div className="flex items-center gap-1" title={permissions.map((perm) => perm.name).join(", ")}>
                          {permissions.slice(0, 3).map((perm) => (
                            <span key={perm.id} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              {perm.name}
                            </span>
                          ))}
                          {permissions.length > 3 ? (
                            <span className="rounded-full bg-ncos-green-100 px-2 py-0.5 text-[10px] font-medium text-ncos-green-800">
                              +{permissions.length - 3} more
                            </span>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className={cn(tdClass, "text-right")}>
                      {isSystemRole ? (
                        <span className="text-xs text-slate-400">Managed by the system</span>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          {onManagePermissions ? (
                            <button type="button" onClick={() => onManagePermissions(role)} className={cn(iconButton, "text-emerald-600 hover:bg-emerald-50")} title="Manage permissions" aria-label={`Manage permissions for ${role.name}`}>
                              <Shield className="h-4 w-4" />
                            </button>
                          ) : null}
                          {onEdit ? (
                            <button type="button" onClick={() => onEdit(role)} className={cn(iconButton, "text-amber-600 hover:bg-amber-50")} title="Edit role" aria-label={`Edit ${role.name}`}>
                              <Edit className="h-4 w-4" />
                            </button>
                          ) : null}
                          {onDelete ? (
                            <button type="button" onClick={() => onDelete(role)} className={cn(iconButton, "text-red-600 hover:bg-red-50")} title="Delete role" aria-label={`Delete ${role.name}`}>
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                      )}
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
