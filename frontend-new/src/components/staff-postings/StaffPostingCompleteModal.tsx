import React, { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "react-toastify";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getErrorMessage, getFieldErrors } from "@/lib/api/errors";
import type {
  CompleteStaffPostingDTO,
  StaffPosting,
} from "@/lib/api/staff-postings";

/**
 * Mount this only while it is open, with a `key` per posting, so its state is
 * initialised fresh from props each time.
 */
interface StaffPostingCompleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Resolves on success (the parent closes the modal); rejects with the API error. */
  onSubmit: (data: CompleteStaffPostingDTO) => Promise<unknown>;
  posting?: StaffPosting | null;
  isLoading?: boolean;
}

type CompleteErrors = Partial<Record<"end_date" | "remarks" | "status", string>>;

const DISCARD_MESSAGE = "You have unsaved changes. Discard them?";

function formatDateForInput(value?: string | null): string {
  if (!value) return "";
  return value.split("T")[0].split(" ")[0];
}

function todayLocal(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function formatDisplayDate(value: string): string {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function StaffPostingCompleteModal({
  isOpen,
  onClose,
  onSubmit,
  posting,
  isLoading = false,
}: StaffPostingCompleteModalProps) {
  const startDate = formatDateForInput(posting?.start_date);
  // Default: the posting's end date, else today (but never before the start date)
  const [initialEndDate] = useState(() => {
    const existing = formatDateForInput(posting?.end_date);
    if (existing) return existing;
    const today = todayLocal();
    return startDate && startDate > today ? startDate : today;
  });
  const [endDate, setEndDate] = useState(initialEndDate);
  const [remarks, setRemarks] = useState("");
  const [errors, setErrors] = useState<CompleteErrors>({});

  const isDirty = endDate !== initialEndDate || remarks.trim() !== "";

  function handleClose() {
    if (isLoading) return;
    if (isDirty && !window.confirm(DISCARD_MESSAGE)) return;
    onClose();
  }

  function validate(): CompleteErrors {
    const next: CompleteErrors = {};
    if (!endDate) {
      next.end_date = "End date is required";
    } else if (startDate && endDate < startDate) {
      // Both are YYYY-MM-DD, so string order is date order
      next.end_date = `End date cannot be before the start date (${formatDisplayDate(startDate)})`;
    }
    return next;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading) return;
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});

    try {
      await onSubmit({
        end_date: endDate,
        remarks: remarks.trim() || undefined,
      });
    } catch (error) {
      const fieldErrors = getFieldErrors(error);
      setErrors({
        end_date: fieldErrors.end_date,
        remarks: fieldErrors.remarks,
        status: fieldErrors.status,
      });
      toast.error(getErrorMessage(error, "Failed to complete posting"));
    }
  }

  if (!posting) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Complete Posting"
      description="Mark this posting as completed and set the end date."
      size="md"
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
    >
      <div className="mb-4 rounded-lg bg-slate-50 p-3">
        <p className="text-sm font-medium text-slate-900">
          {posting.station_name}
        </p>
        <p className="text-xs text-slate-500">
          Service No: {posting.service_no}
          {startDate ? ` • Started ${formatDisplayDate(startDate)}` : null}
        </p>
      </div>

      {errors.status ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errors.status}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="End Date"
          type="date"
          value={endDate}
          min={startDate || undefined}
          onChange={(event) => {
            setEndDate(event.target.value);
            if (errors.end_date) {
              setErrors((prev) => ({ ...prev, end_date: undefined }));
            }
          }}
          error={errors.end_date}
          required
        />

        <div>
          <label
            htmlFor="complete-posting-remarks"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Remarks
          </label>
          <textarea
            id="complete-posting-remarks"
            value={remarks}
            onChange={(event) => setRemarks(event.target.value)}
            className={`w-full min-h-24 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 transition-colors text-sm ${
              errors.remarks ? "border-red-500" : "border-slate-300"
            }`}
            placeholder="Optional"
          />
          {errors.remarks ? (
            <p className="mt-1 text-xs font-medium text-red-600">
              {errors.remarks}
            </p>
          ) : null}
        </div>

        <ModalFooter>
          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button type="submit" isLoading={isLoading} disabled={isLoading}>
            Mark Completed
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
