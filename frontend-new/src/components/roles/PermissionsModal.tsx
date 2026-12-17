import React, { useMemo, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/SearchField";
import { getErrorMessage } from "@/lib/api/errors";
import { type Role, type Permission, groupPermissions } from "@/lib/api/roles";
import { CheckCircle2, Shield } from "lucide-react";

interface PermissionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: Role | null;
  permissions: Permission[];
  /** Permissions are still loading or failed to load. */
  permissionsState?: { isLoading: boolean; error: unknown; onRetry: () => void };
  /** Resolve on success; reject with the API error. */
  onSave: (permissionIds: number[]) => Promise<unknown>;
  isLoading?: boolean;
}

const LEAVE_MESSAGE = "You have unsaved permission changes. Close without saving?";

/** Mount with `key={role.id}` so the selection starts from the role's current permissions. */
export const PermissionsModal: React.FC<PermissionsModalProps> = ({
  isOpen,
  onClose,
  role,
  permissions,
  permissionsState,
  onSave,
  isLoading = false,
}) => {
  const [selected, setSelected] = useState<Set<number>>(() => new Set(role?.permissions.map((p) => p.id) ?? []));
  const [searchTerm, setSearchTerm] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  const groupedPermissions = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const filtered = term
      ? permissions.filter(
          (p) =>
            p.name.toLowerCase().includes(term) ||
            p.description?.toLowerCase().includes(term) ||
            p.group?.toLowerCase().includes(term),
        )
      : permissions;
    return groupPermissions(filtered);
  }, [permissions, searchTerm]);

  const changes = useMemo(() => {
    const original = new Set(role?.permissions.map((p) => p.id) ?? []);
    let added = 0;
    let removed = 0;
    selected.forEach((id) => {
      if (!original.has(id)) added += 1;
    });
    original.forEach((id) => {
      if (!selected.has(id)) removed += 1;
    });
    return { added, removed, any: added + removed > 0 };
  }, [role, selected]);

  if (!role) return null;

  const toggle = (id: number) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });

  const toggleGroup = (groupPerms: Permission[]) => {
    const ids = groupPerms.map((p) => p.id);
    const allSelected = ids.every((id) => selected.has(id));
    setSelected((previous) => {
      const next = new Set(previous);
      ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  const handleClose = () => {
    if (isLoading) return;
    if (changes.any && !window.confirm(LEAVE_MESSAGE)) return;
    onClose();
  };

  const handleSave = async () => {
    setSaveError(null);
    try {
      await onSave(Array.from(selected));
    } catch (error) {
      setSaveError(getErrorMessage(error, "Permissions could not be saved. Please try again."));
    }
  };

  const loadingPermissions = permissionsState?.isLoading ?? false;
  const permissionsError = permissionsState?.error;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={`Permissions: ${role.name}`}
      description="Select the permissions this role should have. Changes apply immediately to everyone holding it."
      size="2xl"
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
    >
      <div className="space-y-4">
        <SearchField
          id="permissions-search"
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Search permissions..."
        />

        <div className="max-h-[50vh] space-y-6 overflow-y-auto pr-1">
          {loadingPermissions ? (
            <div className="space-y-2" aria-label="Loading permissions">
              {[...Array(6)].map((_, index) => (
                <div key={index} className="h-12 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : permissionsError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <p>{getErrorMessage(permissionsError, "Permissions could not be loaded.")}</p>
              <Button type="button" variant="outline" size="sm" className="mt-2" onClick={permissionsState?.onRetry}>
                Try again
              </Button>
            </div>
          ) : groupedPermissions.length === 0 ? (
            <div className="py-8 text-center text-slate-500">No permissions match your search</div>
          ) : (
            groupedPermissions.map(({ group, permissions: groupPerms }) => {
              const allSelected = groupPerms.every((p) => selected.has(p.id));
              const label = searchTerm ? `${allSelected ? "Clear" : "Select"} ${groupPerms.length} shown` : allSelected ? "Deselect all" : "Select all";
              return (
                <fieldset key={group} className="space-y-3">
                  <legend className="flex w-full items-center justify-between border-b border-slate-100 pb-2">
                    <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                      <Shield className="h-3.5 w-3.5 text-ncos-green-500" />
                      {group.replaceAll("_", " ").replaceAll("-", " ")}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleGroup(groupPerms)}
                      className="whitespace-nowrap text-xs font-medium text-ncos-green-600 hover:text-ncos-green-700"
                    >
                      {label}
                    </button>
                  </legend>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {groupPerms.map((perm) => {
                      const isSelected = selected.has(perm.id);
                      return (
                        <label
                          key={perm.id}
                          className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors focus-within:ring-2 focus-within:ring-ncos-green-500 ${
                            isSelected ? "border-ncos-green-200 bg-ncos-green-50" : "border-slate-200 bg-white hover:border-slate-300"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggle(perm.id)}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-ncos-green-700"
                          />
                          <span className="min-w-0 flex-1">
                            <span className={`block break-words text-sm font-medium leading-tight ${isSelected ? "text-ncos-green-900" : "text-slate-700"}`}>
                              {perm.name}
                            </span>
                            {perm.description ? (
                              <span className="mt-1 block text-[11px] text-slate-500 line-clamp-2">{perm.description}</span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })
          )}
        </div>

        {saveError ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {saveError}
          </p>
        ) : null}

        <div className="flex flex-col items-start justify-between gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 text-ncos-green-500" />
              {selected.size} selected
            </span>
            {changes.any ? (
              <span className="whitespace-nowrap text-xs">
                <span className="font-semibold text-green-700">+{changes.added} added</span>
                {", "}
                <span className="font-semibold text-red-700">−{changes.removed} removed</span>
              </span>
            ) : null}
          </div>
          <div className="flex w-full justify-end gap-3 sm:w-auto">
            <Button type="button" variant="ghost" onClick={handleClose} disabled={isLoading}>
              Cancel
            </Button>
            <Button type="button" onClick={handleSave} disabled={!changes.any || loadingPermissions || Boolean(permissionsError)} isLoading={isLoading}>
              Update Permissions
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
