import React, { useState } from "react";
import { Formik, Form, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { AlertTriangle, ChevronLeft, Loader2, Search } from "lucide-react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { DirtyReporter } from "@/components/ui/DirtyReporter";
import {
  type StaffEducation,
  createStaffEducationSchema,
  updateStaffEducationSchema,
} from "@/lib/api/staff-education";
import { type Staff, useStaffList } from "@/lib/api/staff";
import { getPhotoThumbUrl } from "@/lib/api/apiClient";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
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

interface QualificationFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Must return the mutation promise so errors can be shown on the form. */
  onSubmit: QualificationSubmitHandler;
  education?: StaffEducation | null;
  isLoading?: boolean;
}

const createValidation = toFormikValidationSchema(createStaffEducationSchema);
const updateValidation = toFormikValidationSchema(updateStaffEducationSchema);

const MIN_SEARCH_LENGTH = 2;

/** Avatar with initials fallback when there is no photo or it fails to load. */
const StaffAvatar: React.FC<{
  photo?: string | null;
  updatedAt?: string | null;
  surname: string;
  firstName: string;
  className: string;
  fallbackClassName: string;
}> = ({ photo, updatedAt, surname, firstName, className, fallbackClassName }) => (
  <>
    {photo ? (
      <img
        src={getPhotoThumbUrl(photo, updatedAt, 64)}
        alt={`${surname} ${firstName}`}
        loading="lazy"
        decoding="async"
        className={className}
        onError={(e) => {
          e.currentTarget.style.display = "none";
          const fallback = e.currentTarget.nextElementSibling;
          if (fallback) (fallback as HTMLElement).style.display = "flex";
        }}
      />
    ) : null}
    <div className={`${fallbackClassName} ${photo ? "hidden" : ""}`}>
      {surname?.[0]}
      {firstName?.[0]}
    </div>
  </>
);

export const QualificationFormModal: React.FC<QualificationFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  education,
  isLoading = false,
}) => {
  const isEditing = !!education;

  const [stage, setStage] = useState<"search" | "form">(
    education ? "form" : "search",
  );
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);
  const [staffSearch, setStaffSearch] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // The modal stays mounted while closed, so start fresh each time it opens
  // (the page closes it directly after a successful save).
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setStage(education ? "form" : "search");
      setSelectedStaff(null);
      setStaffSearch("");
      setUploadProgress(null);
    }
  }

  const isBusy = isLoading || isSaving;
  const title = isEditing ? "Edit Qualification" : "Add Qualification";

  // Staff search (debounced so each keystroke doesn't hit the heavy staff query)
  const trimmedSearch = staffSearch.trim();
  const debouncedSearch = useDebouncedValue(trimmedSearch, 300);
  const searchEnabled =
    isOpen &&
    !isEditing &&
    stage === "search" &&
    debouncedSearch.length >= MIN_SEARCH_LENGTH;
  const {
    data: staffData,
    isFetching: isFetchingStaff,
    isError: isStaffSearchError,
  } = useStaffList(
    { page: 1, per_page: 10, search: debouncedSearch },
    {},
    { enabled: searchEnabled },
  );
  const isSearchingStaff =
    trimmedSearch.length >= MIN_SEARCH_LENGTH &&
    (trimmedSearch !== debouncedSearch || (searchEnabled && isFetchingStaff));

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
          service_no: selectedStaff?.service_no || "",
          institution: "",
          course: "",
          type: "",
          start_date: "",
          end_date: "",
          url: undefined,
        };

  const confirmDiscard = () =>
    !isDirty || window.confirm(UNSAVED_CHANGES_MESSAGE);

  const handleStaffSelect = (staff: Staff) => {
    setSelectedStaff(staff);
    setStage("form");
  };

  const handleBackToSearch = () => {
    if (isBusy || !confirmDiscard()) return;
    setSelectedStaff(null);
    setStage("search");
  };

  const handleClose = () => {
    // A pending request can't be cancelled from here, so keep the form open until it settles
    if (isBusy) return;
    if (!confirmDiscard()) return;
    onClose();
  };

  const handleFormSubmit = async (
    values: QualificationFormValues,
    helpers: FormikHelpers<QualificationFormValues>,
  ) => {
    const payload: QualificationFormValues = isEditing
      ? buildUpdatePayload(values, initialValues)
      : {
          ...values,
          service_no: selectedStaff?.service_no ?? values.service_no,
        };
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

  // Get display name for description
  const getStaffDisplayName = () => {
    if (isEditing && education?.staff) {
      return `${education.staff.surname} ${education.staff.first_name}`;
    }
    if (isEditing && education) return education.service_no;
    if (selectedStaff) {
      return `${selectedStaff.surname} ${selectedStaff.first_name}`;
    }
    return "";
  };

  const shownStaff = isEditing ? education?.staff : selectedStaff;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={stage === "search" && !isEditing ? "Select Staff Member" : title}
      description={
        stage === "search" && !isEditing
          ? "Search and select a staff member to add their qualification"
          : isEditing
            ? `Update qualification for ${getStaffDisplayName()}`
            : `Adding qualification for ${getStaffDisplayName()}`
      }
      size="xl"
      closeOnBackdrop={!isBusy}
      closeOnEscape={!isBusy}
    >
      {stage === "search" && !isEditing ? (
        // Stage 1: Staff Search
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute w-5 h-5 -translate-y-1/2 left-3 top-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name or service number..."
              value={staffSearch}
              onChange={(e) => setStaffSearch(e.target.value)}
              className="w-full py-3 pl-10 pr-4 border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500"
              autoFocus
            />
          </div>

          <div className="overflow-y-auto max-h-96" aria-live="polite">
            {trimmedSearch.length < MIN_SEARCH_LENGTH ? (
              <div className="py-12 text-center text-slate-500">
                <Search className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                <p>Enter at least {MIN_SEARCH_LENGTH} characters to search</p>
              </div>
            ) : isSearchingStaff ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 text-ncos-green-600 animate-spin" />
              </div>
            ) : isStaffSearchError ? (
              <div className="py-12 text-center text-red-600" role="alert">
                <AlertTriangle className="w-12 h-12 mx-auto mb-3 text-red-300" />
                <p>Couldn't search staff. Try again.</p>
              </div>
            ) : staffData?.data && staffData.data.length > 0 ? (
              <div className="space-y-2">
                {staffData.data.map((staff) => (
                  <button
                    type="button"
                    key={staff.service_no}
                    onClick={() => handleStaffSelect(staff)}
                    className="w-full p-4 text-left transition-colors border rounded-lg border-slate-200 hover:border-ncos-green-500 hover:bg-ncos-green-50"
                  >
                    <div className="flex items-center gap-3">
                      <StaffAvatar
                        photo={staff.photo}
                        updatedAt={staff.updated_at}
                        surname={staff.surname}
                        firstName={staff.first_name}
                        className="object-cover w-12 h-12 border-2 rounded-full border-slate-200"
                        fallbackClassName="w-12 h-12 rounded-full bg-ncos-green-100 text-ncos-green-700 flex items-center justify-center font-semibold border-2 border-ncos-green-200"
                      />
                      <div className="flex-1">
                        <p className="font-medium text-slate-900">
                          {staff.surname} {staff.first_name}{" "}
                          {staff.other_names || ""}
                        </p>
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                          <span>{staff.service_no}</span>
                          <span>•</span>
                          <span>{staff.present_rank_name}</span>
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center text-slate-500">
                <Search className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                <p>No staff found</p>
                <p className="mt-1 text-sm">Try a different search term</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        // Stage 2: Form
        <Formik
          key={education?.id ?? `new-${selectedStaff?.service_no ?? ""}`}
          initialValues={initialValues}
          validationSchema={isEditing ? updateValidation : createValidation}
          onSubmit={handleFormSubmit}
        >
          {({ dirty }) => (
            <Form className="space-y-6">
              <DirtyReporter dirty={dirty} onChange={setIsDirty} />

              {/* Back button for create mode */}
              {!isEditing && selectedStaff && (
                <button
                  type="button"
                  onClick={handleBackToSearch}
                  disabled={isBusy}
                  className="flex items-center gap-2 text-sm transition-colors text-slate-600 hover:text-ncos-green-600 disabled:opacity-60"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Change staff member
                </button>
              )}

              {/* Selected Staff Info */}
              {shownStaff && (
                <div className="p-4 border rounded-lg bg-slate-50 border-slate-200">
                  <div className="flex items-center gap-3">
                    <StaffAvatar
                      photo={shownStaff.photo}
                      updatedAt={shownStaff.updated_at}
                      surname={shownStaff.surname}
                      firstName={shownStaff.first_name}
                      className="object-cover w-12 h-12 rounded-full shrink-0"
                      fallbackClassName="w-12 h-12 rounded-full bg-ncos-green-100 text-ncos-green-700 flex items-center justify-center font-semibold shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-slate-900 wrap-break-word">
                        {shownStaff.surname} {shownStaff.first_name}
                      </p>
                      <p className="text-sm break-all text-slate-500">
                        {shownStaff.service_no}
                      </p>
                    </div>
                  </div>
                </div>
              )}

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
      )}
    </Modal>
  );
};
