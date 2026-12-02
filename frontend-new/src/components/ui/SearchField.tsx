import React from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

interface SearchFieldProps {
  value?: string;
  onChange: (value: string) => void;
  placeholder: string;
  id?: string;
  className?: string;
  inputClassName?: string;
}

/**
 * Labelled search box. It only edits the draft; the filter panel's Search button
 * (or pressing Enter inside its form) applies it.
 */
export const SearchField: React.FC<SearchFieldProps> = ({
  value = "",
  onChange,
  placeholder,
  id = "list-search",
  className,
  inputClassName,
}) => (
  <div className={className}>
    <label
      htmlFor={id}
      className="block mb-1 text-sm font-medium text-slate-700"
    >
      Search
    </label>
    <div className="relative">
      <Search className="absolute w-4 h-4 -translate-y-1/2 left-3 top-1/2 text-slate-400" />
      <input
        id={id}
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "w-full py-2 pl-10 pr-4 text-sm transition-colors border rounded-lg border-slate-300 focus:ring-2 focus:ring-ncos-green-500 focus:border-ncos-green-500",
          inputClassName,
        )}
      />
    </div>
  </div>
);
