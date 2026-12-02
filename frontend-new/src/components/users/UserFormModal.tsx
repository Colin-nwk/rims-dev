import React from "react";
import { Formik, Form, Field, ErrorMessage, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { Loader2, User, Mail, Lock, Eye, EyeOff, Info, KeyRound, Clock } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { DirtyReporter } from "@/components/ui/DirtyReporter";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { applyServerFieldErrors, getErrorMessage } from "@/lib/api/errors";
import {
  type AdminUser,
  type CreateUserDTO,
  type UpdateUserDTO,
  createUserSchema,
  updateUserSchema,
  type CreateUserFormData,
  type UpdateUserFormData,
  USER_STATUS_OPTIONS,
  MIN_PASSWORD_LENGTH,
} from "@/lib/api/users";

interface UserFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Resolves when the request was submitted; rejects with the API error. */
  onSubmit: (data: CreateUserDTO | UpdateUserDTO) => Promise<unknown>;
  user?: AdminUser | null;
  isLoading?: boolean;
}

type FormValues = CreateUserFormData | UpdateUserFormData;

const inputClass = (invalid: boolean) =>
  `w-full rounded-lg border bg-white py-2.5 pl-10 pr-4 text-sm transition-colors outline-none focus:ring-2 ${
    invalid
      ? "border-red-300 focus:border-red-500 focus:ring-red-200"
      : "border-slate-300 focus:border-ncos-green-500 focus:ring-ncos-green-500"
  }`;
const labelClass = "block text-sm font-medium text-slate-700";
const errorClass = "mt-1 text-xs text-red-600";

/** Only the fields that changed, so an edit request never repeats unchanged values. */
function changedFields(initial: FormValues, values: FormValues): UpdateUserDTO {
  const changes: UpdateUserDTO = {};
  if (values.name.trim() !== initial.name) changes.name = values.name.trim();
  if (values.email.trim().toLowerCase() !== initial.email) changes.email = values.email.trim().toLowerCase();
  const status = (values as UpdateUserFormData).status;
  if (status && status !== (initial as UpdateUserFormData).status) changes.status = status;
  if (values.password) {
    changes.password = values.password;
    changes.password_confirmation = values.password_confirmation;
  }
  return changes;
}

export const UserFormModal: React.FC<UserFormModalProps> = ({ isOpen, onClose, onSubmit, user, isLoading = false }) => {
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [showPasswordSection, setShowPasswordSection] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const { setIsDirty, confirmLeave } = useUnsavedChangesGuard();

  const isEditing = !!user;
  const idPrefix = isEditing ? `user-${user.id}` : "user-new";

  const initialValues: FormValues = isEditing
    ? { name: user.name, email: user.email, status: user.status, password: "", password_confirmation: "" }
    : { name: "", email: "", password: "", password_confirmation: "" };

  const handleClose = () => {
    if (isLoading || !confirmLeave()) return;
    setIsDirty(false);
    onClose();
  };

  const handleSubmit = async (values: FormValues, helpers: FormikHelpers<FormValues>) => {
    setFormError(null);
    const payload: CreateUserDTO | UpdateUserDTO = isEditing
      ? changedFields(initialValues, values)
      : { ...(values as CreateUserFormData), name: values.name.trim(), email: values.email.trim().toLowerCase() };

    try {
      await onSubmit(payload);
      setIsDirty(false);
    } catch (error) {
      const fields = applyServerFieldErrors(error, helpers);
      if (fields.length === 0) setFormError(getErrorMessage(error, "We could not submit this request. Please try again."));
    }
  };

  // Reset password section when modal closes
  React.useEffect(() => {
    if (!isOpen) {
      setShowPasswordSection(false);
      setShowPassword(false);
      setShowConfirmPassword(false);
      setFormError(null);
    }
  }, [isOpen]);

  const passwordField = (
    name: "password" | "password_confirmation",
    label: string,
    visible: boolean,
    toggle: () => void,
    errors: Partial<Record<string, string>>,
    touched: Partial<Record<string, boolean>>,
  ) => (
    <div className="space-y-1.5">
      <label htmlFor={`${idPrefix}-${name}`} className={labelClass}>
        {label} {!isEditing && <span className="text-red-500">*</span>}
      </label>
      <div className="relative">
        <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Field
          id={`${idPrefix}-${name}`}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          placeholder="••••••••"
          className={`${inputClass(Boolean(errors[name] && touched[name]))} pr-10`}
        />
        <button
          type="button"
          onClick={toggle}
          className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600"
          aria-label={visible ? "Hide password" : "Show password"}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      <ErrorMessage name={name} component="p" className={errorClass} />
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={isEditing ? "Edit User" : "Create New User"}
      description={isEditing ? "Changes are submitted for approval before they take effect." : "Add a new admin user to the system."}
      size="md"
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
    >
      <Formik
        initialValues={initialValues}
        validationSchema={isEditing ? toFormikValidationSchema(updateUserSchema) : toFormikValidationSchema(createUserSchema)}
        onSubmit={handleSubmit}
        enableReinitialize
        validateOnChange={false}
        validateOnBlur
      >
        {({ errors, touched, setFieldValue, dirty, isSubmitting }) => (
          <Form className="space-y-5" noValidate>
            <DirtyReporter dirty={dirty} onChange={setIsDirty} />

            {isEditing && user.has_pending_change ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                This account already has a change waiting for approval. A new request is reviewed separately.
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor={`${idPrefix}-name`} className={labelClass}>
                Full Name <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Field id={`${idPrefix}-name`} name="name" type="text" autoComplete="name" placeholder="John Doe" className={inputClass(Boolean(errors.name && touched.name))} />
              </div>
              <ErrorMessage name="name" component="p" className={errorClass} />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${idPrefix}-email`} className={labelClass}>
                Email Address <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Field id={`${idPrefix}-email`} name="email" type="email" autoComplete="email" placeholder="john@example.com" className={inputClass(Boolean(errors.email && touched.email))} />
              </div>
              <ErrorMessage name="email" component="p" className={errorClass} />
            </div>

            {isEditing && (
              <div className="space-y-1.5">
                <label htmlFor={`${idPrefix}-status`} className={labelClass}>
                  Status
                </label>
                <Field
                  as="select"
                  id={`${idPrefix}-status`}
                  name="status"
                  className="w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-ncos-green-500 focus:ring-2 focus:ring-ncos-green-500"
                >
                  {USER_STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Field>
                <ErrorMessage name="status" component="p" className={errorClass} />
              </div>
            )}

            {isEditing && !showPasswordSection && (
              <button
                type="button"
                onClick={() => setShowPasswordSection(true)}
                className="flex items-center gap-2 text-sm font-medium text-ncos-green-700 transition-colors hover:text-ncos-green-800"
              >
                <KeyRound className="h-4 w-4" />
                Change Password
              </button>
            )}

            {(!isEditing || showPasswordSection) && (
              <div className="space-y-4">
                {isEditing && (
                  <div className="flex items-center justify-between">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                      <KeyRound className="h-4 w-4 text-slate-500" />
                      Change Password
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPasswordSection(false);
                        setFieldValue("password", "");
                        setFieldValue("password_confirmation", "");
                      }}
                      className="text-xs text-slate-500 transition-colors hover:text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <div className="grid gap-5 sm:grid-cols-2">
                  {passwordField("password", isEditing ? "New Password" : "Password", showPassword, () => setShowPassword((value) => !value), errors, touched)}
                  {passwordField("password_confirmation", "Confirm", showConfirmPassword, () => setShowConfirmPassword((value) => !value), errors, touched)}
                </div>

                <p className="flex items-start gap-1.5 text-xs text-slate-500">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>At least {MIN_PASSWORD_LENGTH} characters</span>
                </p>
              </div>
            )}

            <div className="flex items-start gap-3 rounded-lg border border-amber-100 bg-amber-50 p-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p className="text-xs text-amber-800">
                {isEditing ? "Changes will be submitted for approval before taking effect." : "New user creation requires approval from a supervisor."}
              </p>
            </div>

            {formError ? (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {formError}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={handleClose} disabled={isLoading} className="w-full sm:w-auto">
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading || isSubmitting || (isEditing && !dirty)} className="w-full sm:w-auto">
                {(isLoading || isSubmitting) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isEditing ? "Submit Changes" : "Create User"}
              </Button>
            </div>
          </Form>
        )}
      </Formik>
    </Modal>
  );
};
