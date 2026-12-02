import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/FormAlert";
import { Input } from "@/components/ui/input";
import { useAdminLogin } from "@/hooks/useAuth";
import AuthLayout from "@/layouts/AuthLayout";
import {
  adminLoginSchema,
  type AdminLoginFormData,
} from "@/lib/api/auth/schemas";
import { applyServerErrors } from "@/lib/forms/applyServerErrors";
import { Form, Formik, type FormikHelpers } from "formik";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { takeReturnAfterLogin } from "@/lib/api/apiClient";

export default function AdminLogin() {
  const { mutate: login, isPending } = useAdminLogin();
  const [formError, setFormError] = useState<string | null>(null);

  const initialValues: AdminLoginFormData = {
    email: "",
    password: "",
  };

  const handleSubmit = (
    values: AdminLoginFormData,
    helpers: FormikHelpers<AdminLoginFormData>,
  ) => {
    setFormError(null);
    login(values, {
      onSuccess: () => {
        toast.success("Login successful! Welcome back.");
        window.location.href = takeReturnAfterLogin();
      },
      onError: (error) => {
        if (applyServerErrors(error, helpers, ["email", "password"])) {
          return;
        }
        setFormError(
          error.status === 422
            ? "The email or password is incorrect."
            : error.message || "Login failed. Please try again.",
        );
      },
      onSettled: () => helpers.setSubmitting(false),
    });
  };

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
            Administrator Login
          </h1>
          <p className="text-xs font-medium tracking-wide uppercase sm:text-sm text-slate-500">
            Corrections Registry Information Management System
          </p>
        </div>

        {/* Login Form with Formik */}
        <Formik
          initialValues={initialValues}
          validationSchema={toFormikValidationSchema(adminLoginSchema)}
          onSubmit={handleSubmit}
          validateOnBlur={false}
          validateOnChange={false}
        >
          {({ errors, touched, isSubmitting, getFieldProps }) => (
            <Form className="space-y-4 sm:space-y-5" noValidate>
              {formError && (
                <FormAlert>
                  <p>{formError}</p>
                  <p>
                    Staff members sign in with their service number on the{" "}
                    <Link to="/staff-login" className="font-semibold underline">
                      staff login page
                    </Link>
                    .
                  </p>
                </FormAlert>
              )}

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

              <Input
                label="Password"
                type="password"
                placeholder="••••••••"
                error={touched.password ? errors.password : undefined}
                disabled={isPending || isSubmitting}
                autoComplete="current-password"
                {...getFieldProps("password")}
              />

              {/* Forgot Password Link */}
              <div className="flex items-center justify-end">
                <Link
                  to="/forgot-password?type=user"
                  className="text-xs font-medium transition-colors sm:text-sm text-ncos-green-900 hover:text-gold-600 active:text-gold-700"
                >
                  Forgot password?
                </Link>
              </div>

              {/* Submit Button */}
              <Button
                type="submit"
                className="w-full text-sm text-white shadow-lg sm:text-base shadow-ncos-green-900/20 bg-ncos-green-900 hover:bg-ncos-green-800"
                isLoading={isPending || isSubmitting}
                disabled={isPending || isSubmitting}
              >
                {isPending || isSubmitting ? "Signing in..." : "Sign In"}
              </Button>

              <p className="text-xs text-center sm:text-sm text-slate-600">
                Staff member?{" "}
                <Link
                  to="/staff-login"
                  className="font-semibold text-ncos-green-900 hover:text-gold-600 hover:underline"
                >
                  Go to Staff Login
                </Link>
              </p>
            </Form>
          )}
        </Formik>
      </Card>
    </AuthLayout>
  );
}
