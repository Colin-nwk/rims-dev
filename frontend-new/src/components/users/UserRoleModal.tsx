import React, { useState } from "react";
import { Shield, Plus, Trash2, Loader2, Search, CheckCircle2, UserCog, AlertTriangle, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { type AdminUser, getUserInitials } from "@/lib/api/users";
import { getScopeDescription, useRoles, type Role } from "@/lib/api/roles";
import { getErrorMessage } from "@/lib/api/errors";

interface ConfirmAction {
  type: "attach" | "detach";
  role: Role;
}

interface UserRoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: AdminUser | null;
  /** Resolve on success; reject with the API error. */
  onAssignRole: (userId: number, roleId: number) => Promise<unknown>;
  onRemoveRole: (userId: number, roleId: number) => Promise<unknown>;
  isAssigning?: boolean;
  isRemoving?: boolean;
}

export const UserRoleModal: React.FC<UserRoleModalProps> = ({
  isOpen,
  onClose,
  user,
  onAssignRole,
  onRemoveRole,
  isAssigning = false,
  isRemoving = false,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { data: allRoles = [], isLoading: loadingRoles, isError: rolesFailed, error: rolesError, refetch: refetchRoles } = useRoles();
  const busy = isAssigning || isRemoving;

  if (!user) return null;

  const userRoleIds = user.roles?.map((role) => role.id) || [];
  const availableRoles = allRoles.filter((role) => !userRoleIds.includes(role.id));
  const term = searchQuery.trim().toLowerCase();
  const filteredAvailableRoles = availableRoles.filter(
    (role) => role.name.toLowerCase().includes(term) || getScopeDescription(role).toLowerCase().includes(term),
  );

  const askToConfirm = (type: ConfirmAction["type"], role: Role) => {
    setActionError(null);
    setConfirmAction({ type, role });
  };

  // Keep the confirmation open until the request finishes, so a failure is shown next to it.
  const handleConfirm = async () => {
    if (!confirmAction) return;
    setActionError(null);
    try {
      if (confirmAction.type === "attach") {
        await onAssignRole(user.id, confirmAction.role.id);
      } else {
        await onRemoveRole(user.id, confirmAction.role.id);
      }
      setConfirmAction(null);
    } catch (error) {
      setActionError(getErrorMessage(error, "The role could not be changed. Please try again."));
    }
  };

  const handleCancelConfirm = () => {
    setConfirmAction(null);
    setActionError(null);
  };

  const handleClose = () => {
    if (busy) return;
    handleCancelConfirm();
    setSearchQuery("");
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} size="lg" closeOnBackdrop={!busy} closeOnEscape={!busy}>
      <div className="space-y-6">
        {/* User Header */}
        <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-ncos-green-400 to-ncos-green-600 text-xl font-bold text-white shadow-lg shadow-ncos-green-500/30">
            {getUserInitials(user.name)}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-lg font-bold text-slate-900">{user.name}</h3>
            <p className="truncate text-sm text-slate-500">{user.email}</p>
          </div>
          <div className="hidden items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1.5 sm:flex">
            <UserCog className="h-4 w-4 text-violet-600" />
            <span className="text-sm font-medium text-violet-700">Manage Roles</span>
          </div>
        </div>

        {/* Confirmation */}
        {confirmAction && (
          <div className="rounded-lg border-2 border-amber-200 bg-amber-50 p-4">
            <div className="flex items-start gap-3">
              <div className="shrink-0 rounded-lg bg-amber-100 p-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="font-semibold text-amber-800">
                  {confirmAction.type === "attach" ? "Confirm Role Assignment" : "Confirm Role Removal"}
                </h4>
                <p className="mt-1 text-sm text-amber-700">
                  {confirmAction.type === "attach" ? "Assign" : "Remove"} the role{" "}
                  <span className="font-semibold">"{confirmAction.role.name}"</span> ({getScopeDescription(confirmAction.role)}){" "}
                  {confirmAction.type === "attach" ? "to" : "from"} this user? The change applies immediately.
                </p>
                {actionError ? (
                  <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-700">
                    {actionError}
                  </p>
                ) : null}
                <div className="mt-3 flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={confirmAction.type === "attach" ? "primary" : "danger"}
                    onClick={handleConfirm}
                    disabled={busy}
                    isLoading={busy}
                  >
                    {confirmAction.type === "attach" ? "Yes, Assign" : "Yes, Remove"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={handleCancelConfirm} disabled={busy}>
                    Cancel
                  </Button>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelConfirm}
                disabled={busy}
                aria-label="Cancel"
                className="rounded-lg p-1 transition-colors hover:bg-amber-200"
              >
                <X className="h-4 w-4 text-amber-600" />
              </button>
            </div>
          </div>
        )}

        {/* Current Roles */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Shield className="h-4 w-4 text-violet-500" />
              Current Roles
            </h4>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
              {user.roles?.length || 0} assigned
            </span>
          </div>

          {user.roles && user.roles.length > 0 ? (
            <div className="grid gap-2">
              {user.roles.map((role) => (
                <div key={role.id} className="flex items-center justify-between gap-3 rounded-lg border border-violet-100 bg-violet-50 p-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="rounded-lg bg-violet-200/50 p-1.5">
                      <Shield className="h-4 w-4 text-violet-600" />
                    </div>
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-violet-800" title={role.name}>
                        {role.name}
                      </span>
                      <span className="block truncate text-xs text-violet-600/80">{getScopeDescription(role)}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => askToConfirm("detach", role)}
                    disabled={busy}
                    aria-label={`Remove ${role.name}`}
                    title="Remove role from user"
                    className="flex shrink-0 items-center gap-1.5 rounded-lg bg-red-100 px-2.5 py-1.5 text-xs font-medium text-red-600 transition-all hover:bg-red-200 hover:text-red-700 disabled:opacity-50"
                  >
                    {isRemoving && confirmAction?.role.id === role.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center rounded-lg border-2 border-dashed border-slate-200 bg-slate-50/50 p-6">
              <p className="text-sm text-slate-400">No roles assigned yet</p>
            </div>
          )}
        </div>

        {/* Divider */}
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-white px-3 text-xs font-medium uppercase tracking-wide text-slate-400">Available to assign</span>
          </div>
        </div>

        {/* Available Roles */}
        <div>
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search roles or places..."
              aria-label="Search roles"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm outline-none transition-colors focus:border-ncos-green-500 focus:ring-2 focus:ring-ncos-green-500"
            />
          </div>

          {loadingRoles ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : rolesFailed ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <p>{getErrorMessage(rolesError, "Roles could not be loaded.")}</p>
              <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => refetchRoles()}>
                Try again
              </Button>
            </div>
          ) : filteredAvailableRoles.length > 0 ? (
            <div className="grid max-h-56 gap-2 overflow-y-auto pr-1">
              {filteredAvailableRoles.map((role) => (
                <button
                  type="button"
                  key={role.id}
                  onClick={() => askToConfirm("attach", role)}
                  disabled={busy}
                  className="group flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3 text-left transition-all duration-200 hover:border-ncos-green-300 hover:bg-ncos-green-50 disabled:opacity-50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="rounded-lg bg-slate-200/50 p-1.5 transition-colors group-hover:bg-ncos-green-200/50">
                      <Shield className="h-4 w-4 text-slate-500 transition-colors group-hover:text-ncos-green-600" />
                    </div>
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-slate-700 transition-colors group-hover:text-ncos-green-700">{role.name}</span>
                      <span className="block truncate text-xs text-slate-500">{getScopeDescription(role)}</span>
                    </span>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 rounded-lg bg-ncos-green-100 px-2 py-1 text-xs font-medium text-ncos-green-700 transition-colors group-hover:bg-ncos-green-200">
                    <Plus className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Assign</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-200 bg-slate-50/50 p-8">
              <CheckCircle2 className="mb-2 h-10 w-10 text-emerald-400" />
              <p className="text-sm font-medium text-slate-600">{searchQuery ? "No roles match your search" : "All roles assigned"}</p>
              <p className="mt-1 text-xs text-slate-400">{searchQuery ? "Try a different search term" : "This user has all available roles"}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-100 pt-4">
          <Button variant="outline" onClick={handleClose} disabled={busy}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
};
