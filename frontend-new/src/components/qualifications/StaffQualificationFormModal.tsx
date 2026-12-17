import React, { useState } from "react";
import { Formik, Form, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { Loader2 } from "lucide-react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { DirtyReporter } from "@/components/ui/DirtyReporter";
import {
  type StaffEducation,
  createStaffEducationSchema,
  updateStaffEducationSchema,
} from "@/lib/api/staff-education";
import { CertificateField } from "./CertificateField";
import { QualificationFormFields } from "./QualificationFormFields";
import {
  UNSAVED_CHANGES_MESSAGE,
  buildUpdatePayload,
  formatDateForInput,
  reportSubmitError,
  type QualificationFormValues,
  type QualificationSubmitHandler,
} from "./qualificationForm";

interface StaffQualificationFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Must return the mutation promise so errors can be shown on the form. */
  onSubmit: QualificationSubmitHandler;
  education?: StaffEducation | null;
  isLoading?: boolean;
  /** The service number of the logged-in staff user */
  serviceNo: string;
}

const createValidation = toFormikValidationSchema(createStaffEducationSchema);
const updateValidation = toFormikValidationSchema(updateStaffEducationSchema);

/**
 * Simplified form modal for staff self-service.
 * Skips staff search and auto-fills service_no from the logged-in user.
 */
export const StaffQualificationFormModal: React.FC<
  StaffQualificationFormModalProps
> = ({
  isOpen,
  onClose,
  onSubmit,
  education,
  isLoading = false,
  serviceNo,
}) => {
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const isEditing = !!education;
  const isBusy = isLoading || isSaving;
  const title = isEditing ? "Edit Qualification" : "Add Qualification";

  const initialValues: QualificationFormValues =
    isEditing && education
      ? {
          service_no: education.service_no,
          institution: education.institution,
          course: education.course || "",
          type: education.type,
          start_date: formatDateForInput(education.start_date),
          end_date: formatDateForInput(education.end_date),
          url: undefined,
        }
      : {
          service_no: serviceNo,
          institution: "",
          course: "",
          type: "",
          start_date: "",
          end_date: "",
          url: undefined,
        };

  const handleClose = () => {
    // A pending request can't be cancelled from here, so keep the form open until it settles
    if (isBusy) return;
    if (isDirty && !window.confirm(UNSAVED_CHANGES_MESSAGE)) return;
    onClose();
  };

  const handleFormSubmit = async (
    values: QualificationFormValues,
    helpers: FormikHelpers<QualificationFormValues>,
  ) => {
    const payload: QualificationFormValues = isEditing
      ? { ...buildUpdatePayload(values, initialValues), service_no: serviceNo }
      : { ...values, service_no: serviceNo };
    const hasFile = payload.url instanceof File;

    setIsSaving(true);
    setUploadProgress(hasFile ? 0 : null);
    try {
      await onSubmit(
        payload,
        education?.id,
        hasFile ? setUploadProgress : undefined,
      );
    } catch (error) {
      reportSubmitError(
        error,
        helpers,
        isEditing
          ? "Failed to submit qualification update"
          : "Failed to submit qualification",
      );
    } finally {
      setIsSaving(false);
      setUploadProgress(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={title}
      description={
        isEditing
          ? "Update your qualification details"
          : "Add a new qualification to your profile"
      }
      size="xl"
      closeOnBackdrop={!isBusy}
      closeOnEscape={!isBusy}
    >
      <Formik
        key={education?.id ?? "new"}
        initialValues={initialValues}
        validationSchema={isEditing ? updateValidation : createValidation}
        onSubmit={handleFormSubmit}
      >
        {({ dirty }) => (
          <Form className="space-y-6">
            <DirtyReporter dirty={dirty} onChange={setIsDirty} />
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <QualificationFormFields
                initialType={education?.type ?? ""}
                disabled={isBusy}
              />
              <CertificateField
                existingPath={education?.url}
                isOpen={isOpen}
                disabled={isBusy}
                uploadProgress={uploadProgress}
              />
            </div>

            {/* Form Footer */}
            <ModalFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isBusy}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isBusy || (isEditing && !dirty)}
                title={
                  isEditing && !dirty ? "No changes to save" : undefined
                }
              >
                {isBusy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {uploadProgress !== null
                  ? `Uploading ${uploadProgress}%`
                  : `${isEditing ? "Update" : "Add"} Qualification`}
              </Button>
            </ModalFooter>
          </Form>
        )}
      </Formik>
    </Modal>
  );
};
