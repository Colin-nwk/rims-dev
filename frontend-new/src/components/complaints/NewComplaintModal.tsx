import React, { useMemo } from "react";
import { Formik, Form, Field, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { HelpCircle } from "lucide-react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { applyServerFieldErrors } from "@/lib/api/errors";
import {
  COMPLAINT_CATEGORIES,
  type ComplaintCategory,
  createComplaintSchema,
  type CreateComplaintFormData,
} from "@/lib/api/complaints";

const MESSAGE_MAX_LENGTH = 5000;

interface NewComplaintModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Rejects when the ticket could not be created; field errors from the server are shown on the form. */
  onSubmit: (data: CreateComplaintFormData) => Promise<void>;
  isLoading?: boolean;
  /** Pre-filled subject, e.g. when arriving from a locked profile field. */
  defaultSubject?: string;
  /** Pre-selected category. */
  defaultCategory?: ComplaintCategory;
}

const CATEGORY_OPTIONS = COMPLAINT_CATEGORIES.map((cat) => ({
  value: cat,
  label: cat === "IT" ? "IT Support" : cat,
}));

const PRIORITY_OPTIONS = [
  { value: "low", label: "Low", description: "Non-urgent issues" },
  { value: "medium", label: "Medium", description: "Standard priority" },
  { value: "high", label: "High", description: "Important issues" },
  { value: "critical", label: "Critical", description: "Urgent attention needed" },
] as const;

const FIELD_CLASS =
  "flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-ncos-green-500 focus:border-transparent transition-all";

export const NewComplaintModal: React.FC<NewComplaintModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  isLoading = false,
  defaultSubject = "",
  defaultCategory = "Other",
}) => {
  const initialValues = useMemo<CreateComplaintFormData>(
    () => ({
      subject: defaultSubject,
      category: defaultCategory,
      priority: "medium",
      message: "",
    }),
    [defaultSubject, defaultCategory],
  );

  const handleSubmit = async (
    values: CreateComplaintFormData,
    helpers: FormikHelpers<CreateComplaintFormData>,
  ) => {
    try {
      await onSubmit(values);
      helpers.resetForm();
      onClose();
    } catch (error) {
      // Server-side problems with a field (e.g. a too short description) show on that field;
      // anything else was already reported by the page.
      applyServerFieldErrors(error, helpers);
    } finally {
      helpers.setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!isLoading) {
      onClose();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Create Support Ticket"
      description="Submit a new help desk request"
      size="md"
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
    >
      {/* A fresh form each time it opens or the suggested subject/category changes */}
      <Formik
        key={`${isOpen}-${defaultSubject}-${defaultCategory}`}
        initialValues={initialValues}
        validationSchema={toFormikValidationSchema(createComplaintSchema)}
        onSubmit={handleSubmit}
      >
        {({ errors, touched, isSubmitting, values }) => (
          <Form className="space-y-5" noValidate>
            {/* Subject */}
            <div>
              <label
                htmlFor="subject"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Subject <span className="text-red-500">*</span>
              </label>
              <Field
                as={Input}
                id="subject"
                name="subject"
                placeholder="Brief summary of your issue"
                disabled={isSubmitting}
                aria-invalid={!!(touched.subject && errors.subject)}
                className={
                  touched.subject && errors.subject ? "border-red-500" : ""
                }
              />
              {touched.subject && errors.subject && (
                <p className="mt-1 text-xs text-red-600">{errors.subject}</p>
              )}
            </div>

            {/* Category & Priority Grid */}
            <div className="grid grid-cols-2 gap-4">
              {/* Category */}
              <div>
                <label
                  htmlFor="category"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Category
                </label>
                <Field
                  as="select"
                  id="category"
                  name="category"
                  disabled={isSubmitting}
                  className={FIELD_CLASS}
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Field>
                {touched.category && errors.category && (
                  <p className="mt-1 text-xs text-red-600">{errors.category}</p>
                )}
              </div>

              {/* Priority */}
              <div>
                <label
                  htmlFor="priority"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Priority
                </label>
                <Field
                  as="select"
                  id="priority"
                  name="priority"
                  disabled={isSubmitting}
                  className={FIELD_CLASS}
                >
                  {PRIORITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Field>
                {touched.priority && errors.priority && (
                  <p className="mt-1 text-xs text-red-600">{errors.priority}</p>
                )}
              </div>
            </div>

            {/* Priority Description */}
            <div className="flex items-start gap-2 p-3 rounded-lg bg-slate-50 border border-slate-100">
              <HelpCircle className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
              <p className="text-xs text-slate-500">
                <span className="font-medium text-slate-700">
                  {PRIORITY_OPTIONS.find((p) => p.value === values.priority)?.label}:
                </span>{" "}
                {PRIORITY_OPTIONS.find((p) => p.value === values.priority)?.description}
              </p>
            </div>

            {/* Message: the first message of the ticket, so there is something to answer */}
            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <label
                  htmlFor="message"
                  className="block text-sm font-medium text-slate-700"
                >
                  Describe the issue <span className="text-red-500">*</span>
                </label>
                <span
                  className={`text-xs ${
                    values.message.length > MESSAGE_MAX_LENGTH
                      ? "text-red-600 font-medium"
                      : "text-slate-400"
                  }`}
                >
                  {values.message.length}/{MESSAGE_MAX_LENGTH}
                </span>
              </div>
              <Field
                as="textarea"
                id="message"
                name="message"
                rows={5}
                placeholder="Tell us what happened and what you need help with"
                disabled={isSubmitting}
                aria-invalid={!!(touched.message && errors.message)}
                className={`w-full resize-y rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-ncos-green-500 focus:border-transparent transition-all ${
                  touched.message && errors.message
                    ? "border-red-500"
                    : "border-slate-300"
                }`}
              />
              {touched.message && errors.message && (
                <p className="mt-1 text-xs text-red-600">{errors.message}</p>
              )}
            </div>

            {/* Footer */}
            <ModalFooter className="pt-4 border-t border-slate-100">
              <Button
                type="button"
                variant="ghost"
                onClick={handleClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting} isLoading={isSubmitting}>
                {isSubmitting ? "Creating..." : "Create Ticket"}
              </Button>
            </ModalFooter>
          </Form>
        )}
      </Formik>
    </Modal>
  );
};
