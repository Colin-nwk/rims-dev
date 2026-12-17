import React from "react";
import { ChevronDown } from "lucide-react";

export interface FilterSelectOption {
  value: string | number;
  label: string;
}

interface FilterSelectProps {
  id: string;
  label: string;
  value: string | number | undefined;
  onChange: (value: string) => void;
  /** Label of the empty "no filter" option. */
  placeholder: string;
  options: FilterSelectOption[];
  disabled?: boolean;
  /** Error shown under the select; also marks it invalid for screen readers. */
  error?: string;
}

/**
 * A labelled filter dropdown for the Statistics filter panel.
 */
export const FilterSelect: React.FC<FilterSelectProps> = ({
  id,
  label,
  value,
  onChange,
  placeholder,
  options,
  disabled = false,
  error,
}) => (
  <div>
    <label
      htmlFor={id}
      className="mb-1.5 block text-xs font-medium text-slate-600"
    >
      {label}
    </label>
    <div className="relative">
      <select
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`w-full appearance-none rounded-lg border bg-white px-3 py-2 pr-8 text-sm focus:outline-none focus:ring-1 disabled:cursor-not-allowed disabled:opacity-50 ${
          error
            ? "border-red-400 focus:border-red-500 focus:ring-red-500"
            : "border-slate-300 focus:border-ncos-green-500 focus:ring-ncos-green-500"
        }`}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
    </div>
    {error && (
      <p id={`${id}-error`} className="mt-1 text-xs text-red-600">
        {error}
      </p>
    )}
  </div>
);
