import React from "react";
import { AlertTriangle } from "lucide-react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  /** Red confirm button, for things that cannot be undone. */
  destructive?: boolean;
  isLoading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * Asks before a ticket is escalated or deleted. It replaces the browser's own confirm box,
 * which cannot be styled, blocks the page and is easy to dismiss by accident.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  confirmLabel,
  destructive = false,
  isLoading = false,
  onConfirm,
  onClose,
}) => (
  <Modal
    isOpen={isOpen}
    onClose={onClose}
    size="sm"
    closeOnBackdrop={!isLoading}
    closeOnEscape={!isLoading}
  >
    <div className="text-center">
      <div
        className={`flex items-center justify-center w-14 h-14 mx-auto mb-4 rounded-full ${
          destructive ? "bg-red-100" : "bg-orange-100"
        }`}
      >
        <AlertTriangle
          className={`w-7 h-7 ${destructive ? "text-red-600" : "text-orange-600"}`}
        />
      </div>
      <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
      <p className="mt-2 text-sm text-slate-600">{description}</p>
    </div>
    <ModalFooter className="justify-center mt-6">
      <Button variant="ghost" onClick={onClose} disabled={isLoading}>
        Cancel
      </Button>
      <Button
        variant={destructive ? "danger" : "primary"}
        onClick={onConfirm}
        isLoading={isLoading}
      >
        {confirmLabel}
      </Button>
    </ModalFooter>
  </Modal>
);
