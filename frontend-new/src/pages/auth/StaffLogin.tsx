import { Link } from "react-router-dom";
import { useState } from "react";
import { Formik, Form, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { takeReturnAfterLogin } from "@/lib/api/apiClient";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/FormAlert";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { useStaffLogin } from "@/hooks/useAuth";
import {
  staffLoginSchema,
  type StaffLoginFormData,
} from "@/lib/api/auth/schemas";
import { applyServerErrors } from "@/lib/forms/applyServerErrors";
import AuthLayout from "@/layouts/AuthLayout";

export default function StaffLogin() {
  const { mutate: login, isPending } = useStaffLogin();
  const [formError, setFormError] = useState<string | null>(null);
  const [wrongCredentials, setWrongCredentials] = useState(false);

  const initialValues: StaffLoginFormData = {
    service_no: "",
    password: "",
  };

  const handleSubmit = (
    values: StaffLoginFormData,
    helpers: FormikHelpers<StaffLoginFormData>,
  ) => {
    setFormError(null);
    setWrongCredentials(false);
    login(values, {
      onSuccess: () => {
        toast.success("Login successful! Welcome back.");
        window.location.href = takeReturnAfterLogin();
      },
      onError: (error) => {
        if (applyServerErrors(error, helpers, ["service_no", "password"])) {
          return;
        }
        setWrongCredentials(error.status === 422);
        setFormError(
          error.status === 422
            ? "The service number or password is incorrect."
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
            Staff Login
          </h1>
          <p className="text-xs font-medium tracking-wide uppercase sm:text-sm text-slate-500">
            Corrections Registry Information Management System
          </p>
        </div>

        {/* First-time Login Info */}
        <div className="p-3 mb-4 border rounded-lg sm:p-4 sm:mb-6 bg-blue-50 border-blue-200">
          <p className="text-center text-xs leading-relaxed sm:text-sm text-blue-800">
            <span className="font-semibold">NOTE:</span> If you are logging in
            for the first time, please click{" "}
            <Link
              to="/confirm-service-number"
              className="font-bold underline transition-colors text-blue-600 hover:text-blue-800"
            >
              Confirm Service Number
            </Link>
            .
          </p>
        </div>

        {/* Login Form with Formik */}
        <Formik
          initialValues={initialValues}
          validationSchema={toFormikValidationSchema(staffLoginSchema)}
          onSubmit={handleSubmit}
          validateOnBlur={false}
          validateOnChange={false}
        >
          {({ errors, touched, isSubmitting, getFieldProps }) => (
            <Form className="space-y-4 sm:space-y-5" noValidate>
              {formError && (
                <FormAlert>
                  <p>{formError}</p>
                  {wrongCredentials && (
                    <p>
                      Forgotten it?{" "}
                      <Link
                        to="/forgot-password?type=staff"
                        className="font-semibold underline"
                      >
                        Reset your password
                      </Link>
                      .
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
                  to="/forgot-password?type=staff"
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

              {/* Other entry points */}
              <div className="mt-4 space-y-1 text-center">
                <p className="text-xs text-slate-600 sm:text-sm">
                  Need to contact an administrator?{" "}
                  <Link
                    to="/complaint"
                    className="font-semibold transition-colors text-ncos-green-900 hover:text-gold-600 hover:underline"
                  >
                    Go to Public Complaint Portal
                  </Link>
                </p>
                <p className="text-xs text-slate-600 sm:text-sm">
                  Administrator?{" "}
                  <Link
                    to="/admin-login"
                    className="font-semibold transition-colors text-ncos-green-900 hover:text-gold-600 hover:underline"
                  >
                    Go to Admin Login
                  </Link>
                </p>
              </div>
            </Form>
          )}
        </Formik>
      </Card>
    </AuthLayout>
  );
}
