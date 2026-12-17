import React, { useMemo } from "react";
import { ErrorMessage, Field } from "formik";
import { Calendar, FileText, GraduationCap } from "lucide-react";
import { useGenericData } from "@/lib/api/statistics";
import { todayLocalDate } from "@/lib/api/staff-education";

interface QualificationFormFieldsProps {
  /** The record's stored type, kept selectable even if it is no longer an active option. */
  initialType?: string;
  disabled?: boolean;
}

const INPUT_CLASS =
  "w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500 disabled:bg-slate-100";

/** Institution, course, type and date fields shared by the qualification forms. */
export const QualificationFormFields: React.FC<QualificationFormFieldsProps> = ({
  initialType = "",
  disabled = false,
}) => {
  const { data: genericData } = useGenericData();

  const typeSelectOptions = useMemo(() => {
    const activeTypes =
      genericData?.degree_types?.filter((dt) => dt.status) ?? [];
    const titleSet = new Set(activeTypes.map((dt) => dt.title.trim()));
    const initialTrimmed = initialType.trim();

    const options = activeTypes.map((degreeType) => (
      <option key={degreeType.id} value={degreeType.title}>
        {degreeType.title}
      </option>
    ));

    if (initialTrimmed.length > 0 && !titleSet.has(initialTrimmed)) {
      options.push(
        <option key={`legacy-type-${initialType}`} value={initialType}>
          {initialType}
        </option>,
      );
    }

    return options;
  }, [genericData?.degree_types, initialType]);

  const today = todayLocalDate();

  return (
    <>
      {/* Institution */}
      <div className="md:col-span-2">
        <label className="flex items-center gap-2 mb-2 text-sm font-medium text-slate-700">
          <GraduationCap className="w-4 h-4" />
          Institution <span className="text-red-500">*</span>
        </label>
        <Field
          name="institution"
          type="text"
          maxLength={255}
          disabled={disabled}
          placeholder="Enter institution name"
          className={INPUT_CLASS}
        />
        <ErrorMessage
          name="institution"
          component="p"
          className="mt-1 text-sm text-red-600"
        />
      </div>

      {/* Course */}
      <div className="md:col-span-2">
        <label className="flex items-center gap-2 mb-2 text-sm font-medium text-slate-700">
          <FileText className="w-4 h-4" />
          Course/Degree
        </label>
        <Field
          name="course"
          type="text"
          maxLength={255}
          disabled={disabled}
          placeholder="e.g., B.Sc Computer Science"
          className={INPUT_CLASS}
        />
        <ErrorMessage
          name="course"
          component="p"
          className="mt-1 text-sm text-red-600"
        />
      </div>

      {/* Type */}
      <div>
        <label className="block mb-2 text-sm font-medium text-slate-700">
          Type <span className="text-red-500">*</span>
        </label>
        <Field as="select" name="type" disabled={disabled} className={INPUT_CLASS}>
          <option value="">Select type</option>
          {typeSelectOptions}
        </Field>
        <ErrorMessage
          name="type"
          component="p"
          className="mt-1 text-sm text-red-600"
        />
      </div>

      {/* Start Date */}
      <div>
        <label className="flex items-center gap-2 mb-2 text-sm font-medium text-slate-700">
          <Calendar className="w-4 h-4" />
          Start Date <span className="text-red-500">*</span>
        </label>
        <Field
          name="start_date"
          type="date"
          max={today}
          disabled={disabled}
          className={INPUT_CLASS}
        />
        <ErrorMessage
          name="start_date"
          component="p"
          className="mt-1 text-sm text-red-600"
        />
      </div>

      {/* End Date */}
      <div className="md:col-span-2">
        <label className="flex items-center gap-2 mb-2 text-sm font-medium text-slate-700">
          <Calendar className="w-4 h-4" />
          End Date (Leave empty if ongoing)
        </label>
        <Field
          name="end_date"
          type="date"
          disabled={disabled}
          className={INPUT_CLASS}
        />
        <ErrorMessage
          name="end_date"
          component="p"
          className="mt-1 text-sm text-red-600"
        />
      </div>
    </>
  );
};
