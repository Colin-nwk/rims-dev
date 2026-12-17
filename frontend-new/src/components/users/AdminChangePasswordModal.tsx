import React from "react";
import { useMutation } from "@tanstack/react-query";
import { Formik, Form, Field, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { z } from "zod";
import { toast } from "react-toastify";
import { KeyRound, XCircle } from "lucide-react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api/apiClient";
import { applyServerFieldErrors, getErrorMessage } from "@/lib/api/errors";

/** Same rules as the server (ChangeOwnPasswordRequest): minimum 5 characters, confirmed, not the current one. */
const changeOwnPasswordSchema = z
  .object({
    current_password: z.string().min(1, "Enter your current password"),
    password: z.string().min(5, "The new password must be at least 5 characters"),
    password_confirmation: z.string().min(1, "Confirm the new password"),
  })
  .refine((values) => values.password === values.password_confirmation, {
    path: ["password_confirmation"],
    message: "The new passwords do not match",
  })
  .refine((values) => values.password !== values.current_password, {
    path: ["password"],
    message: "Choose a new password that is different from your current one",
  });

type ChangeOwnPasswordForm = z.infer<typeof changeOwnPasswordSchema>;

const INITIAL_VALUES: ChangeOwnPasswordForm = {
  current_password: "",
  password: "",
  password_confirmation: "",
};

const FIELDS: Array<{ name: keyof ChangeOwnPasswordForm; label: string; autoComplete: string }> = [
  { name: "current_password", label: "Current password", autoComplete: "current-password" },
  { name: "password", label: "New password", autoComplete: "new-password" },
  { name: "password_confirmation", label: "Confirm new password", autoComplete: "new-password" },
];

interface AdminChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Lets a signed-in administrator change their own password (POST /user/change-password). */
export const AdminChangePasswordModal: React.FC<AdminChangePasswordModalProps> = ({
  isOpen,
  onClose,
}) => {
  const changePassword = useMutation({
    mutationFn: async (values: ChangeOwnPasswordForm) => {
      await apiClient.post("/user/change-password", values);
    },
  });

  const handleSubmit = async (
    values: ChangeOwnPasswordForm,
    helpers: FormikHelpers<ChangeOwnPasswordForm>,
  ) => {
    helpers.setStatus(undefined);
    try {
      await changePassword.mutateAsync(values);
      toast.success("Your password has been changed");
      helpers.resetForm();
      onClose();
    } catch (error) {
      const fields = applyServerFieldErrors(error, helpers);
      if (fields.length === 0) {
        helpers.setStatus(getErrorMessage(error, "Your password could not be changed."));
      }
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Change Password"
      description="Enter your current password, then choose a new one"
      size="md"
      closeOnBackdrop={!changePassword.isPending}
      closeOnEscape={!changePassword.isPending}
    >
      <Formik
        key={String(isOpen)}
        initialValues={INITIAL_VALUES}
        validationSchema={toFormikValidationSchema(changeOwnPasswordSchema)}
        onSubmit={handleSubmit}
      >
        {({ errors, touched, status, isSubmitting }) => (
          <Form className="space-y-4" noValidate>
            {status && (
              <div
                role="alert"
                className="p-3 text-sm text-red-700 border border-red-200 rounded-lg bg-red-50"
              >
                {status}
              </div>
            )}

            {FIELDS.map((field) => {
              const showError = !!errors[field.name] && !!touched[field.name];
              return (
                <div key={field.name}>
                  <label
                    htmlFor={field.name}
                    className="block mb-1.5 text-sm font-medium text-slate-700"
                  >
                    {field.label}
                  </label>
                  <Field
                    id={field.name}
                    name={field.name}
                    type="password"
                    autoComplete={field.autoComplete}
                    aria-invalid={showError}
                    disabled={isSubmitting}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-md focus:outline-none focus:ring-2 focus:border-transparent ${
                      showError
                        ? "border-red-500 focus:ring-red-500"
                        : "border-slate-300 focus:ring-ncos-green-500"
                    }`}
                  />
                  {showError && (
                    <p className="mt-1.5 text-xs text-red-600 flex items-center gap-1">
                      <XCircle className="w-3 h-3" />
                      {errors[field.name]}
                    </p>
                  )}
                </div>
              );
            })}

            <ModalFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" isLoading={isSubmitting} disabled={isSubmitting}>
                <KeyRound className="w-4 h-4 mr-2" />
                Change Password
              </Button>
            </ModalFooter>
          </Form>
        )}
      </Formik>
    </Modal>
  );
};
