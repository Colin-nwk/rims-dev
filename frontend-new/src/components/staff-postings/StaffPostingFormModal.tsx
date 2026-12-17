import React, { useState } from "react";
import { ChevronLeft, Loader2, Search } from "lucide-react";
import { toast } from "react-toastify";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  STAFF_POSTING_STATUS_OPTIONS,
  type CreateStaffPostingDTO,
  type StaffPosting,
  type StaffPostingStatus,
  type UpdateStaffPostingDTO,
} from "@/lib/api/staff-postings";
import { type Staff, useStaffList } from "@/lib/api/staff";
import { useGenericData } from "@/lib/api";
import { getPhotoThumbUrl } from "@/lib/api/apiClient";
import { getErrorMessage, getFieldErrors } from "@/lib/api/errors";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { PostingLocationFields } from "@/components/staff/PostingLocationFields";
import {
  POSTING_LOCATION_FIELDS,
  validatePostingLocation,
  type PostingCategory,
} from "@/lib/helpers/postingLocation";
import { getChangedFields } from "@/lib/utils";

interface StaffPostingFormValues extends Record<string, unknown> {
  service_no: string;
  posting_category: PostingCategory | "";
  zone_id: number | "";
  posting_state_id: number | "";
  prison: number | "";
  training_institute_id: number | "";
  start_date: string;
  end_date: string;
  status: StaffPostingStatus;
  reason: string;
  remarks: string;
}

/** Form fields that can show a server (422) error. */
const FORM_FIELDS = [
  "service_no",
  "posting_category",
  "zone_id",
  "posting_state_id",
  "prison",
  "training_institute_id",
  "start_date",
  "end_date",
  "status",
  "reason",
  "remarks",
] as const;

const REASON_MAX_LENGTH = 500;
const DISCARD_MESSAGE = "You have unsaved changes. Discard them?";

/**
 * Mount this only while it is open, with a `key` per posting (e.g. the posting id
 * or "new"), so its state is initialised fresh from props each time.
 */
interface StaffPostingFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Resolves on success (the parent closes the modal); rejects with the API error. */
  onSubmit: (
    data: CreateStaffPostingDTO | UpdateStaffPostingDTO,
    postingId?: number,
  ) => Promise<unknown>;
  posting?: StaffPosting | null;
  isLoading?: boolean;
}

type FormErrors = Partial<Record<string, string>>;

function formatDateForInput(value?: string | null): string {
  if (!value) return "";
  return value.split("T")[0].split(" ")[0];
}

function buildInitialValues(
  posting?: StaffPosting | null,
  staff?: Staff | null,
): StaffPostingFormValues {
  return {
    service_no: posting?.service_no || staff?.service_no || "",
    posting_category: posting?.posting_category || "",
    zone_id: posting?.zone_id ?? "",
    posting_state_id: posting?.state_id ?? "",
    prison: posting?.prison_id ?? "",
    training_institute_id: posting?.training_institute_id ?? "",
    start_date: formatDateForInput(posting?.start_date),
    end_date: formatDateForInput(posting?.end_date),
    status: posting?.status || "active",
    reason: posting?.reason || "",
    remarks: posting?.remarks || "",
  };
}

function normalizeValues(
  values: StaffPostingFormValues,
): StaffPostingFormValues {
  return {
    ...values,
    service_no: values.service_no.trim(),
    reason: values.reason.trim(),
    remarks: values.remarks.trim(),
  };
}

function hasChanges(
  values: StaffPostingFormValues,
  initial: StaffPostingFormValues,
): boolean {
  return (Object.keys(initial) as (keyof StaffPostingFormValues)[]).some(
    (key) => values[key] !== initial[key],
  );
}

function getValidationErrors(
  values: StaffPostingFormValues,
  requireCategory: boolean,
): FormErrors {
  const errors: FormErrors = {
    ...validatePostingLocation(values, "start_date", { requireCategory }),
  };
  if (!values.service_no.trim()) {
    errors.service_no = "Service number is required";
  }
  if (!values.start_date) {
    errors.start_date = "Posting date is required";
  }
  if (!values.status) {
    errors.status = "Status is required";
  }
  // Both are YYYY-MM-DD, so string order is date order
  if (values.end_date && values.start_date && values.end_date < values.start_date) {
    errors.end_date = "End date cannot be before start date";
  }
  if (values.reason.trim().length > REASON_MAX_LENGTH) {
    errors.reason = `Reason must not exceed ${REASON_MAX_LENGTH} characters`;
  }
  return errors;
}

/** Server validation errors, limited to the fields this form shows. */
function getServerFormErrors(error: unknown): FormErrors {
  const fieldErrors = getFieldErrors(error);
  const result: FormErrors = {};
  for (const field of FORM_FIELDS) {
    if (fieldErrors[field]) result[field] = fieldErrors[field];
  }
  return result;
}

function locationPayload(values: StaffPostingFormValues) {
  const numberOrUndefined = (v: number | "") => (v === "" ? undefined : v);
  return {
    posting_category: values.posting_category || undefined,
    zone_id: numberOrUndefined(values.zone_id),
    posting_state_id: numberOrUndefined(values.posting_state_id),
    prison: numberOrUndefined(values.prison),
    training_institute_id: numberOrUndefined(values.training_institute_id),
  };
}

function buildCreatePayload(
  values: StaffPostingFormValues,
): CreateStaffPostingDTO {
  return {
    service_no: values.service_no.trim(),
    ...locationPayload(values),
    start_date: values.start_date,
    end_date: values.end_date || undefined,
    status: values.status,
    reason: values.reason.trim() || undefined,
    remarks: values.remarks.trim() || undefined,
  };
}

export function StaffPostingFormModal({
  isOpen,
  onClose,
  onSubmit,
  posting,
  isLoading = false,
}: StaffPostingFormModalProps) {
  const isEditing = Boolean(posting);
  const [stage, setStage] = useState<"search" | "form">(
    isEditing ? "form" : "search",
  );
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);
  const [staffSearch, setStaffSearch] = useState("");
  // Values the form started from (the posting, or the selected staff member)
  const [initialValues, setInitialValues] = useState<StaffPostingFormValues>(
    () => buildInitialValues(posting, null),
  );
  const [formValues, setFormValues] =
    useState<StaffPostingFormValues>(initialValues);
  const [errors, setErrors] = useState<FormErrors>({});
  const { data: genericData, isLoading: isLoadingGeneric } = useGenericData();
  const requireCategory = !isEditing || Boolean(posting?.posting_category);

  const debouncedSearch = useDebouncedValue(staffSearch.trim(), 300);
  const {
    data: staffData,
    isLoading: isSearchingStaff,
    isError: isStaffSearchError,
  } = useStaffList(
    { page: 1, per_page: 10, search: debouncedSearch },
    {},
    {
      enabled: !isEditing && stage === "search" && debouncedSearch.length >= 2,
    },
  );
  const staffResults = staffData?.data ?? [];
  const isWaitingForDebounce =
    staffSearch.trim() !== debouncedSearch && staffSearch.trim().length >= 2;

  const isDirty = stage === "form" && hasChanges(formValues, initialValues);

  function handleClose() {
    if (isLoading) return;
    if (isDirty && !window.confirm(DISCARD_MESSAGE)) return;
    onClose();
  }

  function handleFieldChange<T extends keyof StaffPostingFormValues>(
    key: T,
    value: StaffPostingFormValues[T],
  ) {
    setFormValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key as string]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  function handleStaffSelect(staff: Staff) {
    const values = buildInitialValues(null, staff);
    setSelectedStaff(staff);
    setStage("form");
    setInitialValues(values);
    setFormValues(values);
    setErrors({});
  }

  function handleBackToSearch() {
    if (isDirty && !window.confirm(DISCARD_MESSAGE)) return;
    setSelectedStaff(null);
    setStage("search");
  }

  async function submitPayload(
    payload: CreateStaffPostingDTO | UpdateStaffPostingDTO,
    postingId?: number,
  ) {
    try {
      await onSubmit(payload, postingId);
    } catch (error) {
      setErrors(getServerFormErrors(error));
      toast.error(
        getErrorMessage(
          error,
          postingId
            ? "Failed to submit posting update"
            : "Failed to submit posting",
        ),
      );
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading) return;
    const validationErrors = getValidationErrors(formValues, requireCategory);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});

    if (!isEditing) {
      if (!selectedStaff?.service_no) {
        toast.error("Select a staff member first");
        setStage("search");
        return;
      }
      await submitPayload(buildCreatePayload(formValues));
      return;
    }

    const normalizedValues = normalizeValues(formValues);
    const normalizedInitial = normalizeValues(initialValues);
    const changedFields = getChangedFields(
      normalizedValues,
      normalizedInitial,
      ["service_no"],
    );
    if (Object.keys(changedFields).length === 0) {
      toast.info("No changes to submit");
      return;
    }
    // Location is submitted as a whole block so the backend can resolve it.
    const locationKeys = [...POSTING_LOCATION_FIELDS, "start_date"];
    if (
      normalizedValues.posting_category &&
      locationKeys.some((key) => key in changedFields)
    ) {
      Object.assign(changedFields, locationPayload(normalizedValues), {
        start_date: normalizedValues.start_date,
      });
    }
    // The server checks end_date against start_date, so send both.
    if ("end_date" in changedFields && normalizedValues.start_date) {
      changedFields.start_date = normalizedValues.start_date;
    }
    await submitPayload(changedFields as UpdateStaffPostingDTO, posting?.id);
  }

  const staffSelection = selectedStaff || posting?.staff;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={
        stage === "search" && !isEditing
          ? "Select Staff Member"
          : isEditing
            ? "Edit Staff Posting"
            : "Add Staff Posting"
      }
      description={
        stage === "search" && !isEditing
          ? "Search and select a staff member to create a posting"
          : isEditing
            ? "Update staff posting details"
            : "Create a new staff posting"
      }
      size="lg"
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
    >
      {stage === "search" && !isEditing ? (
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name or service number..."
              value={staffSearch}
              onChange={(event) => setStaffSearch(event.target.value)}
              className="w-full pl-10 pr-4 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500"
              autoFocus
            />
          </div>

          <div className="max-h-96 overflow-y-auto">
            {staffSearch.trim().length < 2 ? (
              <div className="text-center py-12 text-slate-500">
                <Search className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                <p>Enter at least 2 characters to search</p>
              </div>
            ) : isSearchingStaff || isWaitingForDebounce ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 text-ncos-green-600 animate-spin" />
              </div>
            ) : isStaffSearchError ? (
              <div role="alert" className="text-center py-12 text-red-600">
                <p>Couldn't search staff. Try again.</p>
              </div>
            ) : staffResults.length > 0 ? (
              <div className="space-y-2">
                {staffResults.map((staff) => (
                  <button
                    type="button"
                    key={staff.service_no}
                    onClick={() => handleStaffSelect(staff)}
                    className="w-full p-4 border border-slate-200 rounded-lg hover:border-ncos-green-500 hover:bg-ncos-green-50 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      {staff.photo ? (
                        <img
                          src={getPhotoThumbUrl(
                            staff.photo,
                            staff.updated_at,
                            64,
                          )}
                          alt={`${staff.surname} ${staff.first_name}`}
                          loading="lazy"
                          decoding="async"
                          className="w-12 h-12 rounded-full object-cover border-2 border-slate-200"
                          onError={(event) => {
                            event.currentTarget.style.display = "none";
                            const fallback =
                              event.currentTarget.nextElementSibling;
                            if (fallback) {
                              (fallback as HTMLElement).style.display = "flex";
                            }
                          }}
                        />
                      ) : null}
                      <div
                        className={`w-12 h-12 rounded-full bg-ncos-green-100 text-ncos-green-700 flex items-center justify-center font-semibold border-2 border-ncos-green-200 ${staff.photo ? "hidden" : ""}`}
                      >
                        {staff.surname?.[0]}
                        {staff.first_name?.[0]}
                      </div>
                      <div className="flex-1">
                        <p className="font-medium text-slate-900">
                          {staff.surname} {staff.first_name}{" "}
                          {staff.other_names || ""}
                        </p>
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                          <span>{staff.service_no}</span>
                          <span>•</span>
                          <span>{staff.present_rank_name || "No rank"}</span>
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 text-slate-500">
                <Search className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                <p>No staff found</p>
                <p className="text-sm mt-1">Try a different search term</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {!isEditing && selectedStaff ? (
            <button
              type="button"
              onClick={handleBackToSearch}
              disabled={isLoading}
              className="flex items-center gap-2 text-sm text-slate-600 hover:text-ncos-green-600 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              Change staff member
            </button>
          ) : null}

          {staffSelection ? (
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
              <div className="flex items-center gap-3">
                {staffSelection.photo ? (
                  <>
                    <img
                      src={getPhotoThumbUrl(
                        staffSelection.photo,
                        staffSelection.updated_at,
                        64,
                      )}
                      alt={`${staffSelection.surname} ${staffSelection.first_name}`}
                      loading="lazy"
                      decoding="async"
                      className="w-12 h-12 rounded-full object-cover border-2 border-slate-200"
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                        const fallback =
                          event.currentTarget.nextElementSibling;
                        if (fallback) {
                          (fallback as HTMLElement).style.display = "flex";
                        }
                      }}
                    />
                    <div className="w-12 h-12 rounded-full bg-ncos-green-100 text-ncos-green-700 hidden items-center justify-center font-semibold border-2 border-ncos-green-200">
                      {staffSelection.surname?.[0]}
                      {staffSelection.first_name?.[0]}
                    </div>
                  </>
                ) : (
                  <div className="w-12 h-12 rounded-full bg-ncos-green-100 text-ncos-green-700 flex items-center justify-center font-semibold border-2 border-ncos-green-200">
                    {staffSelection.surname?.[0]}
                    {staffSelection.first_name?.[0]}
                  </div>
                )}
                <div>
                  <p className="font-medium text-slate-900">
                    {staffSelection.surname} {staffSelection.first_name}{" "}
                    {staffSelection.other_names || ""}
                  </p>
                  <p className="text-sm text-slate-500">
                    {staffSelection.service_no} •{" "}
                    {staffSelection.present_rank_name || "No rank"}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <Input
            label="Service Number"
            value={formValues.service_no}
            onChange={(event) =>
              handleFieldChange("service_no", event.target.value)
            }
            disabled
            error={errors.service_no}
            required
          />

          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">
              Posted To
              {requireCategory && <span className="ml-1 text-red-500">*</span>}
            </p>
            <PostingLocationFields
              values={formValues}
              setFieldValue={(field, value) => {
                setFormValues((prev) => ({ ...prev, [field]: value }));
                if (errors[field]) {
                  setErrors((prev) => ({ ...prev, [field]: undefined }));
                }
              }}
              errors={errors}
              genericData={genericData}
              disabled={isLoadingGeneric}
              dateField="start_date"
              columns={2}
            />
          </div>

          <Input
            label="End Date"
            type="date"
            value={formValues.end_date}
            min={formValues.start_date || undefined}
            onChange={(event) =>
              handleFieldChange("end_date", event.target.value)
            }
            error={errors.end_date}
          />

          <div>
            <label
              htmlFor="posting-status"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Status
            </label>
            <select
              id="posting-status"
              value={formValues.status}
              onChange={(event) =>
                handleFieldChange(
                  "status",
                  event.target.value as StaffPostingStatus,
                )
              }
              className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 transition-colors text-sm ${
                errors.status ? "border-red-500" : "border-slate-300"
              }`}
            >
              {STAFF_POSTING_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {errors.status ? (
              <p className="mt-1 text-xs font-medium text-red-600">
                {errors.status}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="posting-reason"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Reason
            </label>
            <textarea
              id="posting-reason"
              value={formValues.reason}
              maxLength={REASON_MAX_LENGTH}
              onChange={(event) =>
                handleFieldChange("reason", event.target.value)
              }
              className={`w-full min-h-20 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 transition-colors text-sm ${
                errors.reason ? "border-red-500" : "border-slate-300"
              }`}
              placeholder="Optional"
            />
            <div className="mt-1 flex items-start justify-between gap-2">
              {errors.reason ? (
                <p className="text-xs font-medium text-red-600">
                  {errors.reason}
                </p>
              ) : (
                <span />
              )}
              <span className="text-xs text-slate-400">
                {formValues.reason.length}/{REASON_MAX_LENGTH}
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="posting-remarks"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Remarks
            </label>
            <textarea
              id="posting-remarks"
              value={formValues.remarks}
              onChange={(event) =>
                handleFieldChange("remarks", event.target.value)
              }
              className={`w-full min-h-24 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 transition-colors text-sm ${
                errors.remarks ? "border-red-500" : "border-slate-300"
              }`}
              placeholder="Optional"
            />
            {errors.remarks ? (
              <p className="mt-1 text-xs font-medium text-red-600">
                {errors.remarks}
              </p>
            ) : null}
          </div>

          <ModalFooter>
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={isLoading} disabled={isLoading}>
              {isEditing ? "Submit Update" : "Submit Posting"}
            </Button>
          </ModalFooter>
        </form>
      )}
    </Modal>
  );
}
