import React, { useMemo } from "react";
import { CheckCircle } from "lucide-react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import {
  type ChangeRequest,
  getModelName,
  getTypeColor,
} from "@/lib/api/change-requests";

interface BulkApproveModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The selected requests (as loaded on the current page). */
  requests: ChangeRequest[];
  onConfirm: () => void;
  isLoading?: boolean;
}

/** Confirmation for approving several requests: what kinds are selected, and a warning for deletions. */
export const BulkApproveModal: React.FC<BulkApproveModalProps> = ({
  isOpen,
  onClose,
  requests,
  onConfirm,
  isLoading = false,
}) => {
  const groups = useMemo(() => {
    const counts = new Map<string, { type: ChangeRequest["type"]; model: string; count: number }>();
    requests.forEach((request) => {
      const model = getModelName(request.model_type);
      const key = `${request.type}:${model}`;
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { type: request.type, model, count: 1 });
    });
    return [...counts.values()].sort((a, b) => b.count - a.count);
  }, [requests]);

  const deleteCount = requests.filter((request) => request.type === "DELETE").length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Approve ${requests.length} Request${requests.length === 1 ? "" : "s"}`}
      description="Each approved change is applied immediately"
      size="md"
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
    >
      <div className="space-y-4">
        {deleteCount > 0 && (
          <div role="alert" className="p-3 border border-red-200 rounded-lg bg-red-50">
            <p className="text-sm text-red-700">
              <strong>Warning:</strong> {deleteCount} of the selected requests
              {deleteCount === 1 ? " is a deletion" : " are deletions"}. Approving
              will permanently delete {deleteCount === 1 ? "that record" : "those records"}.
              This cannot be undone.
            </p>
          </div>
        )}

        <div className="border rounded-lg border-slate-200 divide-y divide-slate-100">
          {groups.map((group) => (
            <div
              key={`${group.type}:${group.model}`}
              className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${getTypeColor(group.type)}`}
                >
                  {group.type}
                </span>
                <span className="text-slate-700">{group.model}</span>
              </div>
              <span className="font-semibold text-slate-900">{group.count}</span>
            </div>
          ))}
        </div>

        <p className="text-xs text-slate-500">
          Requests that can no longer be approved (for example, already handled by
          someone else) are skipped and listed afterwards; the rest still go through.
        </p>
      </div>

      <ModalFooter>
        <Button variant="outline" onClick={onClose} disabled={isLoading}>
          Cancel
        </Button>
        <Button
          onClick={onConfirm}
          disabled={isLoading || requests.length === 0}
          isLoading={isLoading}
          className="bg-emerald-600 hover:bg-emerald-700"
        >
          <CheckCircle className="w-4 h-4 mr-2" />
          Approve {requests.length}
        </Button>
      </ModalFooter>
    </Modal>
  );
};
