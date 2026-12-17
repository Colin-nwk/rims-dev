import React from "react";
import { Modal, ModalFooter } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DirtyReporter } from "@/components/ui/DirtyReporter";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { applyServerFieldErrors, getErrorMessage } from "@/lib/api/errors";
import { Formik, Form, Field, type FormikHelpers } from "formik";
import { toFormikValidationSchema } from "zod-formik-adapter";
import { type Role, type CreateRoleFormData, createRoleSchema, editRoleFormSchema, generateSlug } from "@/lib/api/roles";
import { useGenericData } from "@/lib/api/statistics";
import { Info, Globe, Loader2, MapPin } from "lucide-react";

interface RoleFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  role?: Role | null;
  /** Resolve on success; reject with the API error. */
  onSubmit: (data: CreateRoleFormData) => Promise<unknown>;
  isLoading?: boolean;
  /** Only admins who have full access can hand it out. */
  canGrantFullAccess?: boolean;
}

const selectClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm transition-colors focus:border-ncos-green-500 focus:ring-2 focus:ring-ncos-green-500 disabled:cursor-not-allowed disabled:bg-slate-100";

/** Mount with a `key` per role so the form always starts from that role's values. */
export const RoleFormModal: React.FC<RoleFormModalProps> = ({
  isOpen,
  onClose,
  role,
  onSubmit,
  isLoading = false,
  canGrantFullAccess = true,
}) => {
  const isEditMode = !!role;
  const { data: genericData, isLoading: isLoadingGeneric } = useGenericData();
  const { setIsDirty, confirmLeave } = useUnsavedChangesGuard();
  const [formError, setFormError] = React.useState<string | null>(null);

  // Only the most specific place is stored; fill in its state and zone so the cascading
  // selects show where it sits.
  const prisonState = genericData?.prisons?.find((p) => p.id === role?.prison_id)?.state_id ?? null;
  const stateId = role?.state_id || prisonState;
  const zoneId = role?.zone_id || genericData?.states?.find((s) => s.id === stateId)?.zone_id || null;

  const initialValues: CreateRoleFormData = {
    name: role?.name || "",
    slug: role?.slug || "",
    prison_id: role?.prison_id || null,
    state_id: stateId || null,
    zone_id: zoneId,
    scopeless: role?.scopeless || false,
    permissions: role?.permissions?.map((p) => p.id) || [],
  };

  const handleSubmit = async (values: CreateRoleFormData, helpers: FormikHelpers<CreateRoleFormData>) => {
    setFormError(null);
    try {
      await onSubmit(values);
      setIsDirty(false);
    } catch (error) {
      const fields = applyServerFieldErrors(error, helpers);
      if (fields.length === 0) setFormError(getErrorMessage(error, "The role could not be saved. Please try again."));
    }
  };

  const handleClose = () => {
    if (isLoading || !confirmLeave()) return;
    setIsDirty(false);
    onClose();
  };

  /** What the role will actually be able to see, given the most specific place picked. */
  const effectiveScope = (values: CreateRoleFormData): string => {
    if (values.scopeless) return "Everything, in every zone, state and custodial center";
    const prison = genericData?.prisons?.find((p) => p.id === values.prison_id);
    if (prison) return `Custodial center: ${prison.prison_name}`;
    const state = genericData?.states?.find((s) => s.id === values.state_id);
    if (state) return `Everything in ${state.state} state`;
    const zone = genericData?.zones?.find((z) => z.id === values.zone_id);
    if (zone) return `Everything in ${zone.zone}`;
    return "Only each holder's own records (no place picked)";
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={isEditMode ? `Edit Role: ${role.name}` : "Create New Role"}
      description={isEditMode ? "Update the role details below" : "Define a new role for your system"}
      size="lg"
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
    >
      <Formik
        initialValues={initialValues}
        validationSchema={toFormikValidationSchema(isEditMode ? editRoleFormSchema : createRoleSchema)}
        onSubmit={handleSubmit}
        // Re-run once the place lists load, so the derived zone/state appear.
        enableReinitialize
      >
        {({ errors, touched, values, setFieldValue, setFieldTouched, isValid, dirty, isSubmitting }) => (
          <Form className="space-y-6" noValidate>
            <DirtyReporter dirty={dirty} onChange={setIsDirty} />

            <div>
              <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-slate-700">
                Role Name <span className="text-red-500">*</span>
              </label>
              <Field
                as={Input}
                id="name"
                name="name"
                placeholder="e.g. Finance Admin"
                error={touched.name && errors.name ? errors.name : undefined}
                disabled={isLoading}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  const name = e.target.value;
                  setFieldValue("name", name);
                  if (!isEditMode) setFieldValue("slug", generateSlug(name));
                }}
              />
            </div>

            {!isEditMode && (
              <div>
                <label htmlFor="slug" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Slug <span className="text-red-500">*</span>
                </label>
                <Field
                  as={Input}
                  id="slug"
                  name="slug"
                  placeholder="e.g. finance-admin"
                  error={touched.slug && errors.slug ? errors.slug : undefined}
                  disabled={isLoading}
                />
                <p className="mt-1 text-xs text-slate-500">
                  Lowercase letters, numbers and hyphens. Cannot be changed after the role is created.
                </p>
              </div>
            )}

            {/* Full access */}
            <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <input
                type="checkbox"
                id="scopeless"
                checked={Boolean(values.scopeless)}
                disabled={isLoading || (!canGrantFullAccess && !values.scopeless)}
                onChange={(event) => {
                  setFieldValue("scopeless", event.target.checked);
                  if (event.target.checked) {
                    // Hidden scope fields would otherwise still be saved.
                    setFieldValue("zone_id", null);
                    setFieldValue("state_id", null);
                    setFieldValue("prison_id", null);
                  }
                }}
                className="mt-0.5 h-4 w-4 accent-ncos-green-700"
              />
              <div className="flex-1">
                <label htmlFor="scopeless" className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-900">
                  <Globe className="h-4 w-4 text-purple-500" />
                  Full Access (Scopeless)
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  The role reaches all records regardless of zone, state or custodial center.
                  {!canGrantFullAccess ? " Only an administrator with full access can turn this on." : ""}
                </p>
              </div>
            </div>

            {!values.scopeless && (
              <fieldset className="space-y-4 rounded-lg border border-slate-200 p-4">
                <legend className="px-1 text-sm font-medium text-slate-700">Where this role applies</legend>
                <p className="text-xs text-slate-500">
                  Pick a zone, then narrow to a state or custodial center if needed. Only the most specific place you pick is saved.
                  Leave all three empty for a self-service role that only reaches each holder's own records.
                </p>

                {isLoadingGeneric ? (
                  <div className="flex items-center justify-center py-4">
                    <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                    <span className="ml-2 text-sm text-slate-500">Loading places...</span>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label htmlFor="zone_id" className="mb-1.5 block text-xs font-medium text-slate-600">
                        Zone
                      </label>
                      <select
                        id="zone_id"
                        value={values.zone_id || ""}
                        onChange={(e) => {
                          setFieldValue("zone_id", e.target.value ? parseInt(e.target.value, 10) : null);
                          setFieldValue("state_id", null);
                          setFieldValue("prison_id", null);
                          setFieldTouched("zone_id", true, false);
                        }}
                        disabled={isLoading}
                        aria-invalid={Boolean(touched.zone_id && errors.zone_id)}
                        className={selectClass}
                      >
                        <option value="">Select zone</option>
                        {genericData?.zones?.filter((z) => z.status).map((zone) => (
                          <option key={zone.id} value={zone.id}>
                            {zone.zone}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="state_id" className="mb-1.5 block text-xs font-medium text-slate-600">
                        State <span className="font-normal text-slate-400">(optional)</span>
                      </label>
                      <select
                        id="state_id"
                        value={values.state_id || ""}
                        onChange={(e) => {
                          setFieldValue("state_id", e.target.value ? parseInt(e.target.value, 10) : null);
                          setFieldValue("prison_id", null);
                        }}
                        disabled={isLoading || !values.zone_id}
                        className={selectClass}
                      >
                        <option value="">{values.zone_id ? "Whole zone" : "Select zone first"}</option>
                        {genericData?.states
                          ?.filter((s) => s.status && s.zone_id === values.zone_id)
                          .map((state) => (
                            <option key={state.id} value={state.id}>
                              {state.state}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="prison_id" className="mb-1.5 block text-xs font-medium text-slate-600">
                        Custodial Center <span className="font-normal text-slate-400">(optional)</span>
                      </label>
                      <select
                        id="prison_id"
                        value={values.prison_id || ""}
                        onChange={(e) => setFieldValue("prison_id", e.target.value ? parseInt(e.target.value, 10) : null)}
                        disabled={isLoading || !values.state_id}
                        className={selectClass}
                      >
                        <option value="">{values.state_id ? "Whole state" : "Select state first"}</option>
                        {genericData?.prisons
                          ?.filter((p) => p.status && p.state_id === values.state_id)
                          .map((prison) => (
                            <option key={prison.id} value={prison.id}>
                              {prison.prison_name}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                )}
                {touched.zone_id && errors.zone_id ? (
                  <p role="alert" className="text-xs text-red-600">
                    {errors.zone_id}
                  </p>
                ) : null}
              </fieldset>
            )}

            <p className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <MapPin className="h-4 w-4 shrink-0 text-ncos-green-600" />
              <span>
                <span className="font-semibold">Can see:</span> {effectiveScope(values)}
              </span>
            </p>

            {!isEditMode && (
              <div className="flex items-start gap-3 rounded-lg border border-ncos-green-200 bg-ncos-green-50 p-4">
                <Info className="h-5 w-5 shrink-0 text-ncos-green-600" />
                <p className="text-xs text-ncos-green-800">
                  After creating the role, assign its permissions with the Manage Permissions action in the table.
                </p>
              </div>
            )}

            {formError ? (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {formError}
              </p>
            ) : null}

            <ModalFooter>
              <Button type="button" variant="ghost" onClick={handleClose} disabled={isLoading}>
                Cancel
              </Button>
              <Button type="submit" disabled={!isValid || isSubmitting || (!dirty && isEditMode)} isLoading={isLoading}>
                {isEditMode ? "Save Changes" : "Create Role"}
              </Button>
            </ModalFooter>
          </Form>
        )}
      </Formik>
    </Modal>
  );
};
