import React from "react";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { type AdminUser, getUserInitials } from "@/lib/api/users";

interface UserDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  user: AdminUser | null;
  isLoading?: boolean;
  /** Server error from the last attempt, shown in the modal. */
  error?: string | null;
}

/** Deleting an admin account is submitted for approval, like creating or editing one. */
export const UserDeleteModal: React.FC<UserDeleteModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  user,
  isLoading = false,
  error,
}) => {
  if (!user) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      showCloseButton={false}
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
    >
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100">
          <AlertTriangle className="h-8 w-8 text-red-600" />
        </div>

        <h3 className="mb-2 text-xl font-bold text-slate-900">Request user deletion?</h3>
        <p className="mb-6 text-sm text-slate-500">
          The account is deleted only after an approver accepts the request.
        </p>

        <div className="mb-6 flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 p-4 text-left">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-ncos-green-400 to-ncos-green-600 font-bold text-white shadow-md">
            {getUserInitials(user.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-sm text-slate-500">{user.email}</p>
          </div>
        </div>

        <div className="mb-6 space-y-2 text-left">
          <p className="text-sm text-slate-600">Once approved, this will:</p>
          <ul className="space-y-1.5 text-sm text-slate-500">
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-400" />
              Delete the admin account permanently
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-400" />
              Remove all of its role assignments
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-400" />
              Sign it out of every device
            </li>
          </ul>
        </div>

        {error ? (
          <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-left text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading} className="w-full sm:flex-1">
            Cancel
          </Button>
          <Button type="button" variant="danger" onClick={onConfirm} disabled={isLoading} className="w-full sm:flex-1">
            {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
            Submit for approval
          </Button>
        </div>
      </div>
    </Modal>
  );
};
