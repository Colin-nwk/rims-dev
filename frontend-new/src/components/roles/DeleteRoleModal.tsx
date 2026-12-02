import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { type Role, roleHolderCount } from "@/lib/api/roles";
import { AlertTriangle, Info } from "lucide-react";

interface DeleteRoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: Role | null;
  onConfirm: () => void;
  isLoading?: boolean;
  /** Server error from the last attempt, shown in the modal. */
  error?: string | null;
}

/** Mount with a `key` per role so the typed confirmation starts empty each time. */
export const DeleteRoleModal: React.FC<DeleteRoleModalProps> = ({ isOpen, onClose, role, onConfirm, isLoading = false, error }) => {
  const [typedName, setTypedName] = useState("");
  if (!role) return null;

  const holders = roleHolderCount(role);
  // Removing a role people hold takes their access away at once, so make it deliberate.
  const needsTypedName = holders > 0;
  const confirmed = !needsTypedName || typedName.trim() === role.name;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Delete Role" size="md" closeOnBackdrop={!isLoading} closeOnEscape={!isLoading}>
      <div className="flex flex-col items-center space-y-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full border border-red-100 bg-red-50 text-red-500">
          <AlertTriangle className="h-8 w-8" />
        </div>

        <div>
          <h3 className="text-xl font-bold text-slate-900">Delete "{role.name}"?</h3>
          <p className="mt-2 text-sm text-slate-600">
            It has {role.permissions?.length || 0} permission{role.permissions?.length === 1 ? "" : "s"}.
          </p>
          {holders > 0 ? (
            <p className="mt-2 text-sm font-semibold text-red-700">
              {holders} {holders === 1 ? "person holds" : "people hold"} this role ({role.users_count ?? 0} admin, {role.staff_count ?? 0} staff) and will lose its access immediately.
            </p>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Nobody holds this role.</p>
          )}
        </div>

        <div className="w-full rounded-lg border border-slate-200 bg-slate-50 p-4 text-left">
          <div className="flex items-start gap-3">
            <Info className="h-5 w-5 shrink-0 text-slate-400" />
            <p className="text-xs text-slate-600">Deleted roles cannot be recovered.</p>
          </div>
        </div>

        {needsTypedName ? (
          <div className="w-full text-left">
            <label htmlFor="delete-role-confirm" className="mb-1 block text-sm font-medium text-slate-700">
              Type <span className="font-semibold">{role.name}</span> to confirm
            </label>
            <input
              id="delete-role-confirm"
              value={typedName}
              onChange={(event) => setTypedName(event.target.value)}
              autoComplete="off"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-ncos-green-500 focus:outline-none focus:ring-2 focus:ring-ncos-green-500"
            />
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="w-full rounded-lg border border-red-200 bg-red-50 p-3 text-left text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <div className="grid w-full grid-cols-2 gap-3 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            Keep Role
          </Button>
          <Button variant="danger" onClick={onConfirm} isLoading={isLoading} disabled={!confirmed}>
            Delete Role
          </Button>
        </div>
      </div>
    </Modal>
  );
};
