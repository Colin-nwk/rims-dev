import React from "react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Formik, Form, Field, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import {
  type ChangeRequest,
  rejectRequestSchema,
  type RejectRequestFormData,
} from "@/lib/api/change-requests";
import { applyServerFieldErrors, getErrorMessage } from "@/lib/api/errors";
import { AlertTriangle, XCircle } from "lucide-react";

const REASON_MAX_LENGTH = 500;
const INITIAL_VALUES: RejectRequestFormData = { reason: "" };

interface RejectModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The request being rejected; omit and pass `bulkCount` to reject several at once. */
  request?: ChangeRequest | null;
  /** Number of selected requests when rejecting in bulk. */
  bulkCount?: number;
  /**
   * Called with the reason. Resolve when done (the form then resets); reject with the
   * API error to keep the typed reason and show the server's message.
   */
  onConfirm: (reason: string) => Promise<unknown>;
  isLoading?: boolean;
}

export const RejectModal: React.FC<RejectModalProps> = ({
  isOpen,
  onClose,
  request,
  bulkCount,
  onConfirm,
  isLoading = false,
}) => {
  const isBulk = !request && !!bulkCount;
  if (!request && !isBulk) return null;

  const handleSubmit = async (
    values: RejectRequestFormData,
    helpers: FormikHelpers<RejectRequestFormData>,
  ) => {
    helpers.setStatus(undefined);
    try {
      await onConfirm(values.reason.trim());
      helpers.resetForm();
    } catch (error) {
      // Keep what was typed; put a validation error on the field, anything else above the form
      const fields = applyServerFieldErrors(error, helpers);
      if (!fields.includes("reason")) {
        helpers.setStatus(getErrorMessage(error, "The request could not be rejected."));
      }
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isBulk ? `Reject ${bulkCount} Requests` : "Reject Request"}
      description={
        isBulk
          ? "This reason will be recorded on every selected request"
          : "Please provide a reason for rejecting this request"
      }
      size="md"
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
    >
      <Formik
        // A fresh form per request (and per open) so a cancelled reason never carries over
        key={`${request?.id ?? "bulk"}-${isOpen}`}
        initialValues={INITIAL_VALUES}
        validationSchema={toFormikValidationSchema(rejectRequestSchema)}
        onSubmit={handleSubmit}
      >
        {({ errors, touched, isValid, values, status, isSubmitting }) => {
          const busy = isLoading || isSubmitting;
          const showError = !!errors.reason && !!touched.reason;
          return (
            <Form className="space-y-6" noValidate>
              {/* Warning Banner */}
              <div className="flex items-start gap-3 p-4 border border-amber-200 rounded-lg bg-amber-50">
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-medium text-amber-800">
                    This action cannot be undone
                  </h4>
                  <p className="mt-1 text-sm text-amber-700">
                    {isBulk
                      ? `All ${bulkCount} selected requests will be marked as rejected and the requesters will be notified.`
                      : "Once rejected, this change request will be marked as rejected and the requester will be notified."}
                  </p>
                </div>
              </div>

              {/* Request Summary */}
              {request && (
                <div className="p-4 border rounded-lg bg-slate-50 border-slate-200">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-slate-500">Request ID</span>
                      <p className="font-medium text-slate-900">#{request.id}</p>
                    </div>
                    <div>
                      <span className="text-slate-500">Type</span>
                      <p className="font-medium text-slate-900">{request.type}</p>
                    </div>
                    {request.service_no && (
                      <div className="col-span-2">
                        <span className="text-slate-500">Service No</span>
                        <p className="font-mono font-medium text-slate-900">
                          {request.service_no}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {status && (
                <div
                  role="alert"
                  className="p-3 text-sm text-red-700 border border-red-200 rounded-lg bg-red-50"
                >
                  {status}
                </div>
              )}

              {/* Rejection Reason Field */}
              <div>
                <label
                  htmlFor="reason"
                  className="block mb-1.5 text-sm font-medium text-slate-700"
                >
                  Rejection Reason <span className="text-red-500">*</span>
                </label>
                <Field
                  as="textarea"
                  id="reason"
                  name="reason"
                  rows={4}
                  maxLength={REASON_MAX_LENGTH}
                  aria-invalid={showError}
                  aria-describedby="reason-help"
                  placeholder="Please explain why this request is being rejected..."
                  className={`w-full px-3 py-2 text-sm bg-white border rounded-md placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:border-transparent transition-colors ${
                    showError
                      ? "border-red-500 focus:ring-red-500"
                      : "border-slate-300 focus:ring-indigo-500"
                  }`}
                  disabled={busy}
                />
                {showError && (
                  <p className="mt-1.5 text-xs text-red-600 flex items-center gap-1">
                    <XCircle className="w-3 h-3" />
                    {errors.reason}
                  </p>
                )}
                <div
                  id="reason-help"
                  className="mt-1.5 flex items-start justify-between gap-3 text-xs text-slate-500"
                >
                  <span>
                    Minimum 10 characters. This message will be visible to the
                    {isBulk ? " requesters." : " requester."}
                  </span>
                  <span
                    className={
                      values.reason.trim().length < 10
                        ? "text-slate-400"
                        : "text-slate-600"
                    }
                  >
                    {values.reason.length}/{REASON_MAX_LENGTH}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <ModalFooter>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onClose}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  disabled={!isValid || !values.reason.trim() || busy}
                  isLoading={busy}
                >
                  <XCircle className="w-4 h-4 mr-2" />
                  {isBulk ? `Reject ${bulkCount} Requests` : "Reject Request"}
                </Button>
              </ModalFooter>
            </Form>
          );
        }}
      </Formik>
    </Modal>
  );
};
