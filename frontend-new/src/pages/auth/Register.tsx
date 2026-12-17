import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/FormAlert";
import { Input } from "@/components/ui/input";
import type { ApiError } from "@/lib/api/types";
import { applyServerErrors } from "@/lib/forms/applyServerErrors";
import { useConfirmServiceNumber, useSetPassword } from "@/hooks/useAuth";
import AuthLayout from "@/layouts/AuthLayout";
import {
  confirmServiceNumberSchema,
  setPasswordSchema,
  type ConfirmServiceNumberFormData,
  type SetPasswordFormData,
} from "@/lib/api/auth/schemas";
import { Form, Formik, type FormikHelpers } from "formik";
import { ArrowLeft, CheckCircle, User } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { toFormikValidationSchema } from "zod-formik-adapter";

type Step = "confirm" | "password";

/** Why a registration step failed, so the right help can be shown. */
type RegisterError =
  | { kind: "mismatch" }
  | { kind: "registered" }
  | { kind: "other"; message: string };

const toRegisterError = (error: ApiError): RegisterError => {
  if (error.status === 404) return { kind: "mismatch" };
  if (error.status === 409) return { kind: "registered" };
  return {
    kind: "other",
    message: error.message || "Something went wrong. Please try again.",
  };
};

function RegisterErrorAlert({ error }: { error: RegisterError }) {
  if (error.kind === "registered") {
    return (
      <FormAlert title="This account is already set up">
        <p>
          <Link to="/staff-login" className="font-semibold underline">
            Sign in
          </Link>{" "}
          with your service number and password, or{" "}
          <Link to="/forgot-password?type=staff" className="font-semibold underline">
            reset your password
          </Link>{" "}
          if you no longer have it.
        </p>
      </FormAlert>
    );
  }

  if (error.kind === "mismatch") {
    return (
      <FormAlert>
        <p>
          Service number, file number and IPPIS do not match our records. Check
          them and try again, or{" "}
          <Link to="/complaint" className="font-semibold underline">
            make a request
          </Link>{" "}
          to an administrator for help.
        </p>
      </FormAlert>
    );
  }

  return (
    <FormAlert>
      <p>{error.message}</p>
    </FormAlert>
  );
}

interface ConfirmedStaff {
  service_no: string;
  file_no: string;
  ippis: string;
  first_name: string;
  surname: string;
}

export default function Register() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("confirm");
  const [confirmedStaff, setConfirmedStaff] = useState<ConfirmedStaff | null>(
    null,
  );
  const [confirmError, setConfirmError] = useState<RegisterError | null>(null);
  const [passwordError, setPasswordError] = useState<RegisterError | null>(null);

  const { mutate: confirmServiceNumber, isPending: isConfirming } =
    useConfirmServiceNumber();
  const { mutate: setPassword, isPending: isSettingPassword } =
    useSetPassword();

  const confirmInitialValues: ConfirmServiceNumberFormData = {
    service_no: "",
    file_no: "",
    ippis: "",
  };

  const passwordInitialValues: SetPasswordFormData = {
    service_no: confirmedStaff?.service_no || "",
    file_no: confirmedStaff?.file_no || "",
    ippis: confirmedStaff?.ippis || "",
    password: "",
    password_confirmation: "",
  };

  const handleConfirm = (
    values: ConfirmServiceNumberFormData,
    helpers: FormikHelpers<ConfirmServiceNumberFormData>,
  ) => {
    setConfirmError(null);
    confirmServiceNumber(values, {
      onSuccess: (response) => {
        toast.success("Service number confirmed! Please set your password.");
        setConfirmedStaff({
          service_no: response.data?.service_no || values.service_no,
          file_no: values.file_no,
          ippis: values.ippis,
          first_name: response.data?.first_name || "",
          surname: response.data?.surname || "",
        });
        setPasswordError(null);
        setStep("password");
      },
      onError: (error) => {
        if (!applyServerErrors(error, helpers, ["service_no", "file_no", "ippis"])) {
          setConfirmError(toRegisterError(error));
        }
      },
      onSettled: () => helpers.setSubmitting(false),
    });
  };

  const handleSetPassword = (
    values: SetPasswordFormData,
    helpers: FormikHelpers<SetPasswordFormData>,
  ) => {
    if (!confirmedStaff) return;
    setPasswordError(null);

    setPassword(
      {
        ...values,
        service_no: confirmedStaff.service_no,
        file_no: confirmedStaff.file_no,
        ippis: confirmedStaff.ippis,
      },
      {
        onSuccess: () => {
          toast.success(
            "Password set successfully! Please login with your credentials.",
          );
          navigate("/staff-login");
        },
        onError: (error) => {
          if (!applyServerErrors(error, helpers, ["password", "password_confirmation"])) {
            setPasswordError(toRegisterError(error));
          }
        },
        onSettled: () => helpers.setSubmitting(false),
      },
    );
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
            {step === "confirm"
              ? "Confirm Service Number"
              : "Set Your Password"}
          </h1>
          <p className="text-xs font-medium tracking-wide uppercase sm:text-sm text-slate-500">
            {step === "confirm"
              ? "Step 1 of 2: Verify your details"
              : "Step 2 of 2: Create your password"}
          </p>
        </div>

        {/* Progress Indicator */}
        <div className="flex items-center justify-center gap-2 mb-6">
          <div
            className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-semibold transition-colors ${
              step === "confirm"
                ? "bg-ncos-green-900 text-white"
                : "bg-ncos-green-100 text-ncos-green-900"
            }`}
          >
            {step === "password" ? <CheckCircle className="w-5 h-5" /> : "1"}
          </div>
          <div
            className={`w-12 h-1 rounded-full transition-colors ${
              step === "password" ? "bg-ncos-green-900" : "bg-slate-200"
            }`}
          />
          <div
            className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-semibold transition-colors ${
              step === "password"
                ? "bg-ncos-green-900 text-white"
                : "bg-slate-200 text-slate-400"
            }`}
          >
            2
          </div>
        </div>

        {/* Step 1: Confirm Service Number */}
        {step === "confirm" && (
          <Formik
            initialValues={confirmInitialValues}
            validationSchema={toFormikValidationSchema(
              confirmServiceNumberSchema,
            )}
            onSubmit={handleConfirm}
            validateOnBlur={false}
            validateOnChange={false}
          >
            {({ errors, touched, isSubmitting, getFieldProps }) => (
              <Form className="space-y-4 sm:space-y-5" noValidate>
                {confirmError && <RegisterErrorAlert error={confirmError} />}

                <Input
                  label="Service Number"
                  type="text"
                  placeholder="Enter your service number"
                  error={touched.service_no ? errors.service_no : undefined}
                  disabled={isConfirming || isSubmitting}
                  autoComplete="username"
                  autoFocus
                  {...getFieldProps("service_no")}
                />

                <Input
                  label="File Number"
                  type="text"
                  placeholder="Enter your file number"
                  error={touched.file_no ? errors.file_no : undefined}
                  disabled={isConfirming || isSubmitting}
                  autoComplete="off"
                  {...getFieldProps("file_no")}
                />

                <Input
                  label="IPPIS Number"
                  type="text"
                  placeholder="Enter your IPPIS number"
                  error={touched.ippis ? errors.ippis : undefined}
                  disabled={isConfirming || isSubmitting}
                  autoComplete="off"
                  {...getFieldProps("ippis")}
                />

                <Button
                  type="submit"
                  className="w-full text-sm text-white shadow-lg sm:text-base shadow-ncos-green-900/20 bg-ncos-green-900 hover:bg-ncos-green-800"
                  isLoading={isConfirming || isSubmitting}
                  disabled={isConfirming || isSubmitting}
                >
                  {isConfirming || isSubmitting
                    ? "Verifying..."
                    : "Confirm Details"}
                </Button>
              </Form>
            )}
          </Formik>
        )}

        {/* Step 2: Set Password */}
        {step === "password" && confirmedStaff && (
          <Formik
            initialValues={passwordInitialValues}
            validationSchema={toFormikValidationSchema(setPasswordSchema)}
            onSubmit={handleSetPassword}
            validateOnBlur={false}
            validateOnChange={false}
            enableReinitialize
          >
            {({ errors, touched, isSubmitting, getFieldProps }) => (
              <Form className="space-y-4 sm:space-y-5" noValidate>
                {passwordError && <RegisterErrorAlert error={passwordError} />}

                {/* Confirmed Staff Display */}
                <div className="p-4 rounded-lg bg-ncos-green-50 border border-ncos-green-200">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center justify-center w-10 h-10 rounded-full bg-ncos-green-100">
                      <User className="w-5 h-5 text-ncos-green-700" />
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">
                        {confirmedStaff.first_name} {confirmedStaff.surname}
                      </p>
                      <p className="text-xs text-slate-500">
                        Service No: {confirmedStaff.service_no}
                      </p>
                      <p className="text-xs text-slate-500">
                        File No: {confirmedStaff.file_no} - IPPIS:{" "}
                        {confirmedStaff.ippis}
                      </p>
                    </div>
                  </div>
                </div>

                <Input
                  label="Password"
                  type="password"
                  placeholder="Create a password"
                  error={touched.password ? errors.password : undefined}
                  disabled={isSettingPassword || isSubmitting}
                  autoComplete="new-password"
                  autoFocus
                  {...getFieldProps("password")}
                />

                <Input
                  label="Confirm Password"
                  type="password"
                  placeholder="Re-enter your password"
                  error={
                    touched.password_confirmation
                      ? errors.password_confirmation
                      : undefined
                  }
                  disabled={isSettingPassword || isSubmitting}
                  autoComplete="new-password"
                  {...getFieldProps("password_confirmation")}
                />

                <p className="text-xs text-slate-500">
                  Password must be at least 5 characters long.
                </p>

                <Button
                  type="submit"
                  className="w-full text-sm text-white shadow-lg sm:text-base shadow-ncos-green-900/20 bg-ncos-green-900 hover:bg-ncos-green-800"
                  isLoading={isSettingPassword || isSubmitting}
                  disabled={isSettingPassword || isSubmitting}
                >
                  {isSettingPassword || isSubmitting
                    ? "Setting Password..."
                    : "Set Password & Continue"}
                </Button>

                <button
                  type="button"
                  onClick={() => {
                    setStep("confirm");
                    setConfirmError(null);
                    setPasswordError(null);
                  }}
                  className="flex items-center justify-center w-full gap-2 text-sm text-slate-600 hover:text-slate-900 transition-colors"
                  disabled={isSettingPassword || isSubmitting}
                >
                  <ArrowLeft className="w-4 h-4" />
                  Go back to Step 1
                </button>
              </Form>
            )}
          </Formik>
        )}

        {/* Login Link */}
        <div className="mt-6 text-center">
          <p className="text-sm text-slate-600">
            Already have a valid account?{" "}
            <Link
              to="/staff-login"
              className="font-semibold text-ncos-green-900 hover:text-ncos-green-700 transition-colors"
            >
              Sign In
            </Link>
          </p>
        </div>
      </Card>
    </AuthLayout>
  );
}
