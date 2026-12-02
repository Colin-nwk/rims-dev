import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/FormAlert";
import { Input } from "@/components/ui/input";
import { useForgotPassword, useStaffForgotPassword } from "@/hooks/useAuth";
import AuthLayout from "@/layouts/AuthLayout";
import {
  forgotPasswordSchema,
  staffForgotPasswordSchema,
  type ForgotPasswordFormData,
  type StaffForgotPasswordFormData,
} from "@/lib/api/auth/schemas";
import type { ApiError } from "@/lib/api/types";
import { applyServerErrors } from "@/lib/forms/applyServerErrors";
import { Form, Formik, type FormikHelpers } from "formik";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toFormikValidationSchema } from "zod-formik-adapter";

const NO_EMAIL_MESSAGE = "No email address is set for this staff account.";
const SENT_FALLBACK =
  "If an account with those details exists, a password reset link has been sent.";

export default function ForgotPassword() {
  const [searchParams, setSearchParams] = useSearchParams();
  const isStaff = searchParams.get("type") === "staff";
  const loginPath = isStaff ? "/staff-login" : "/admin-login";

  const [formError, setFormError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  const { mutate: forgotPassword, isPending: isUserPending } = useForgotPassword();
  const { mutate: staffForgotPassword, isPending: isStaffPending } = useStaffForgotPassword();
  const isPending = isUserPending || isStaffPending;

  const switchTo = (staff: boolean) => {
    setFormError(null);
    setSentMessage(null);
    setSearchParams({ type: staff ? "staff" : "user" }, { replace: true });
  };

  const handleError = (
    error: ApiError,
    form: Parameters<typeof applyServerErrors>[1],
    fields: string[],
  ) => {
    if (!applyServerErrors(error, form, fields)) {
      setFormError(error.message || "We could not send the reset link. Please try again.");
    }
  };

  const handleUserSubmit = (
    values: ForgotPasswordFormData,
    helpers: FormikHelpers<ForgotPasswordFormData>,
  ) => {
    setFormError(null);
    forgotPassword(values, {
      onSuccess: (response) => setSentMessage(response.message || SENT_FALLBACK),
      onError: (error) => handleError(error, helpers, ["email"]),
      onSettled: () => helpers.setSubmitting(false),
    });
  };

  const handleStaffSubmit = (
    values: StaffForgotPasswordFormData,
    helpers: FormikHelpers<StaffForgotPasswordFormData>,
  ) => {
    setFormError(null);
    staffForgotPassword(values, {
      onSuccess: (response) => setSentMessage(response.message || SENT_FALLBACK),
      onError: (error) => handleError(error, helpers, ["service_no", "email"]),
      onSettled: () => helpers.setSubmitting(false),
    });
  };

  const tabClass = (active: boolean) =>
    `px-4 py-2 text-sm font-medium rounded-md transition-colors ${
      active ? "bg-white text-ncos-green-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
    }`;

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
            Forgot Password
          </h1>
          <p className="text-xs font-medium tracking-wide uppercase sm:text-sm text-slate-500">
            Corrections Registry Information Management System
          </p>
        </div>

        {sentMessage ? (
          <div className="space-y-4">
            <FormAlert tone="success" title="Check your email">
              <p>{sentMessage}</p>
              <p>The link expires in 60 minutes. Check your spam folder if it does not arrive.</p>
            </FormAlert>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => setSentMessage(null)}
            >
              Send another link
            </Button>
          </div>
        ) : (
          <>
            {/* Toggle between account types */}
            <div className="flex items-center justify-center mb-6">
              <div className="flex items-center p-1 bg-gray-100 rounded-lg" role="group" aria-label="Account type">
                <button type="button" aria-pressed={!isStaff} onClick={() => switchTo(false)} className={tabClass(!isStaff)}>
                  Admin User
                </button>
                <button type="button" aria-pressed={isStaff} onClick={() => switchTo(true)} className={tabClass(isStaff)}>
                  Staff Member
                </button>
              </div>
            </div>

            <div className="p-3 mb-4 text-sm text-center bg-blue-50 border border-blue-200 rounded-lg sm:p-4 sm:mb-6 text-blue-800">
              {isStaff
                ? "Enter your service number and the email address on your record to receive a password reset link."
                : "Enter your email address to receive a password reset link."}
            </div>

            {isStaff ? (
              <Formik
                key="staff"
                initialValues={{ service_no: "", email: "" } as StaffForgotPasswordFormData}
                validationSchema={toFormikValidationSchema(staffForgotPasswordSchema)}
                onSubmit={handleStaffSubmit}
                validateOnBlur={true}
                validateOnChange={false}
              >
                {({ errors, touched, isSubmitting, getFieldProps }) => (
                  <Form className="space-y-4 sm:space-y-5" noValidate>
                    {formError && (
                      <FormAlert>
                        <p>{formError}</p>
                        {formError === NO_EMAIL_MESSAGE && (
                          <p>
                            <Link to="/complaint" className="font-semibold underline">
                              Send a request
                            </Link>{" "}
                            and an administrator will help you reset it.
                          </p>
                        )}
                      </FormAlert>
                    )}

                    <Input
                      label="Service Number"
                      type="text"
                      placeholder="00001"
                      error={touched.service_no ? errors.service_no : undefined}
                      disabled={isPending || isSubmitting}
                      autoComplete="username"
                      autoFocus
                      {...getFieldProps("service_no")}
                    />

                    <div>
                      <Input
                        label="Email Address"
                        type="email"
                        placeholder="email@example.com"
                        error={touched.email ? errors.email : undefined}
                        disabled={isPending || isSubmitting}
                        autoComplete="email"
                        {...getFieldProps("email")}
                      />
                      <p className="mt-2 text-xs text-slate-500">
                        No email address on your record?{" "}
                        <Link
                          to="/complaint"
                          className="font-semibold text-ncos-green-900 hover:text-gold-600 hover:underline"
                        >
                          Send a request
                        </Link>{" "}
                        to an administrator for help.
                      </p>
                    </div>

                    <Button
                      type="submit"
                      className="w-full text-sm text-white shadow-lg sm:text-base shadow-ncos-green-900/20 bg-ncos-green-900 hover:bg-ncos-green-800"
                      isLoading={isPending || isSubmitting}
                      disabled={isPending || isSubmitting}
                    >
                      {isPending || isSubmitting ? "Sending..." : "Send Reset Link"}
                    </Button>
                  </Form>
                )}
              </Formik>
            ) : (
              <Formik
                key="user"
                initialValues={{ email: "" } as ForgotPasswordFormData}
                validationSchema={toFormikValidationSchema(forgotPasswordSchema)}
                onSubmit={handleUserSubmit}
                validateOnBlur={true}
                validateOnChange={false}
              >
                {({ errors, touched, isSubmitting, getFieldProps }) => (
                  <Form className="space-y-4 sm:space-y-5" noValidate>
                    {formError && <FormAlert>{formError}</FormAlert>}

                    <Input
                      label="Email Address"
                      type="email"
                      placeholder="admin@example.com"
                      error={touched.email ? errors.email : undefined}
                      disabled={isPending || isSubmitting}
                      autoComplete="email"
                      autoFocus
                      {...getFieldProps("email")}
                    />

                    <Button
                      type="submit"
                      className="w-full text-sm text-white shadow-lg sm:text-base shadow-ncos-green-900/20 bg-ncos-green-900 hover:bg-ncos-green-800"
                      isLoading={isPending || isSubmitting}
                      disabled={isPending || isSubmitting}
                    >
                      {isPending || isSubmitting ? "Sending..." : "Send Reset Link"}
                    </Button>
                  </Form>
                )}
              </Formik>
            )}
          </>
        )}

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
