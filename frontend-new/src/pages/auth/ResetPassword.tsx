import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/FormAlert";
import { Input } from "@/components/ui/input";
import { useResetPassword, useStaffResetPassword } from "@/hooks/useAuth";
import AuthLayout from "@/layouts/AuthLayout";
import {
  resetPasswordSchema,
  staffResetPasswordSchema,
  type ResetPasswordFormData,
  type StaffResetPasswordFormData,
} from "@/lib/api/auth/schemas";
import type { ApiError } from "@/lib/api/types";
import { applyServerErrors } from "@/lib/forms/applyServerErrors";
import { Form, Formik, type FormikHelpers } from "formik";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toFormikValidationSchema } from "zod-formik-adapter";

export default function ResetPassword() {
  const [searchParams] = useSearchParams();

  // Extract token and email/service_no from the link in the email
  const token = searchParams.get("token") || "";
  const email = searchParams.get("email") || "";
  const serviceNo = searchParams.get("service_no") || "";

  // Staff links carry a service number, administrator links an email address
  const isStaff = !!serviceNo;
  const isLinkComplete = !!token && (!!email || !!serviceNo);
  const loginPath = isStaff ? "/staff-login" : "/admin-login";
  const requestLinkPath = `/forgot-password?type=${isStaff ? "staff" : "user"}`;

  const [formError, setFormError] = useState<string | null>(null);
  const [linkExpired, setLinkExpired] = useState(false);
  const [isDone, setIsDone] = useState(false);

  const { mutate: resetPassword, isPending: isUserPending } = useResetPassword();
  const { mutate: staffResetPassword, isPending: isStaffPending } = useStaffResetPassword();
  const isPending = isUserPending || isStaffPending;

  const handleError = (error: ApiError, form: Parameters<typeof applyServerErrors>[1]) => {
    if (applyServerErrors(error, form, ["password", "password_confirmation"])) {
      return;
    }
    // Problems with the link itself (expired, already used, wrong account)
    const isLinkProblem = error.status === 422 || !!error.errors?.token;
    setLinkExpired(isLinkProblem);
    setFormError(
      isLinkProblem
        ? "This reset link is invalid or has expired."
        : error.message || "We could not reset your password. Please try again.",
    );
  };

  const handleUserSubmit = (
    values: ResetPasswordFormData,
    helpers: FormikHelpers<ResetPasswordFormData>,
  ) => {
    setFormError(null);
    resetPassword(values, {
      onSuccess: () => setIsDone(true),
      onError: (error) => handleError(error, helpers),
      onSettled: () => helpers.setSubmitting(false),
    });
  };

  const handleStaffSubmit = (
    values: StaffResetPasswordFormData,
    helpers: FormikHelpers<StaffResetPasswordFormData>,
  ) => {
    setFormError(null);
    staffResetPassword(values, {
      onSuccess: () => setIsDone(true),
      onError: (error) => handleError(error, helpers),
      onSettled: () => helpers.setSubmitting(false),
    });
  };

  const passwordFields = (
    errors: Partial<Record<"password" | "password_confirmation", string>>,
    touched: Partial<Record<"password" | "password_confirmation", boolean>>,
    disabled: boolean,
    getFieldProps: (name: string) => object,
  ) => (
    <>
      <Input
        label="New Password"
        type="password"
        placeholder="••••••••"
        error={touched.password ? errors.password : undefined}
        disabled={disabled}
        autoComplete="new-password"
        autoFocus
        {...getFieldProps("password")}
      />
      <Input
        label="Confirm New Password"
        type="password"
        placeholder="••••••••"
        error={touched.password_confirmation ? errors.password_confirmation : undefined}
        disabled={disabled}
        autoComplete="new-password"
        {...getFieldProps("password_confirmation")}
      />
    </>
  );

  const submitButton = (busy: boolean) => (
    <Button
      type="submit"
      className="w-full text-sm text-white shadow-lg sm:text-base shadow-ncos-green-900/20 bg-ncos-green-900 hover:bg-ncos-green-800"
      isLoading={busy}
      disabled={busy}
    >
      {busy ? "Resetting..." : "Reset Password"}
    </Button>
  );

  const errorAlert = formError && (
    <FormAlert>
      <p>{formError}</p>
      {linkExpired && (
        <p>
          <Link to={requestLinkPath} className="font-semibold underline">
            Request a new reset link
          </Link>
          .
        </p>
      )}
    </FormAlert>
  );

  let content;
  if (!isLinkComplete) {
    content = (
      <div className="space-y-4">
        <FormAlert title="This reset link is incomplete">
          <p>
            Open the link exactly as it appears in the email, or request a new
            one.
          </p>
        </FormAlert>
        <Link to={requestLinkPath} className="block">
          <Button type="button" className="w-full text-white bg-ncos-green-900 hover:bg-ncos-green-800">
            Request a new reset link
          </Button>
        </Link>
      </div>
    );
  } else if (isDone) {
    content = (
      <div className="space-y-4">
        <FormAlert tone="success" title="Password reset">
          <p>Your password has been changed. You can now sign in with it.</p>
        </FormAlert>
        <Link to={loginPath} className="block">
          <Button type="button" className="w-full text-white bg-ncos-green-900 hover:bg-ncos-green-800">
            Go to Sign In
          </Button>
        </Link>
      </div>
    );
  } else if (isStaff) {
    content = (
      <Formik
        initialValues={{ token, service_no: serviceNo, password: "", password_confirmation: "" } as StaffResetPasswordFormData}
        validationSchema={toFormikValidationSchema(staffResetPasswordSchema)}
        onSubmit={handleStaffSubmit}
        validateOnBlur={true}
        validateOnChange={false}
      >
        {({ errors, touched, isSubmitting, getFieldProps }) => (
          <Form className="space-y-4 sm:space-y-5" noValidate>
            {errorAlert}
            <Input label="Service Number" type="text" value={serviceNo} disabled readOnly autoComplete="username" />
            {passwordFields(errors, touched, isPending || isSubmitting, getFieldProps)}
            {submitButton(isPending || isSubmitting)}
          </Form>
        )}
      </Formik>
    );
  } else {
    content = (
      <Formik
        initialValues={{ token, email, password: "", password_confirmation: "" } as ResetPasswordFormData}
        validationSchema={toFormikValidationSchema(resetPasswordSchema)}
        onSubmit={handleUserSubmit}
        validateOnBlur={true}
        validateOnChange={false}
      >
        {({ errors, touched, isSubmitting, getFieldProps }) => (
          <Form className="space-y-4 sm:space-y-5" noValidate>
            {errorAlert}
            <Input label="Email Address" type="email" value={email} disabled readOnly autoComplete="username" />
            {passwordFields(errors, touched, isPending || isSubmitting, getFieldProps)}
            {submitButton(isPending || isSubmitting)}
          </Form>
        )}
      </Formik>
    );
  }

  return (
    <AuthLayout>
      <Card className="w-full max-w-md p-6 mx-auto shadow-2xl sm:p-8 backdrop-blur-md bg-white/95 border-white/20">
        {/* Header */}
        <div className="mb-6 text-center sm:mb-8">
          <div className="flex items-center justify-center w-16 h-16 p-2 mx-auto mb-3 bg-white border-2 shadow-lg sm:w-20 sm:h-20 sm:mb-4 rounded-xl border-gold-500">
            <img
              src="/logo.png"
              alt="Nigerian Correctional Service Logo"
              className="object-contain w-full h-full"
            />
          </div>
          <h1 className="mb-2 text-xl font-semibold sm:text-2xl text-slate-900">
            Reset Password
          </h1>
          <p className="text-xs font-medium tracking-wide uppercase sm:text-sm text-slate-500">
            Corrections Registry Information Management System
          </p>
        </div>

        {isLinkComplete && !isDone && (
          <div className="p-3 mb-4 text-sm bg-blue-50 border border-blue-200 rounded-lg sm:p-4 sm:mb-6 text-blue-800">
            <p className="text-center">
              Enter your new password. It must be at least 5 characters long.
            </p>
          </div>
        )}

        {content}

        {/* Back to Login Link */}
        <div className="mt-4 text-center">
          <Link
            to={loginPath}
            className="text-xs font-medium transition-colors sm:text-sm text-ncos-green-900 hover:text-gold-600"
          >
            Back to Login
          </Link>
        </div>
      </Card>
    </AuthLayout>
  );
}
