import React from "react";
import { RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface FilterActionsProps {
  /** Filters are currently applied: show the Reset button. */
  showReset: boolean;
  onReset: () => void;
  /** The controls differ from what is applied: remind the user to press Search. */
  hasPendingChanges?: boolean;
  /** Block Search while the chosen filters are invalid. */
  submitDisabled?: boolean;
  className?: string;
}

/**
 * Bottom row of a filter panel: Search applies the chosen filters, and Reset
 * (only while filters are applied) clears them. Render inside the panel's <form>.
 */
export const FilterActions: React.FC<FilterActionsProps> = ({
  showReset,
  onReset,
  hasPendingChanges = false,
  submitDisabled = false,
  className,
}) => (
  <div
    className={cn(
      "flex flex-wrap items-center gap-2 pt-4 mt-4 border-t border-slate-200",
      className,
    )}
  >
    <Button
      type="submit"
      size="sm"
      className="h-9 px-4"
      disabled={submitDisabled}
    >
      <Search className="w-4 h-4 mr-1.5" />
      Search
    </Button>
    {showReset && (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onReset}
        className="h-9 px-4 text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
      >
        <RotateCcw className="w-4 h-4 mr-1.5" />
        Reset
      </Button>
    )}
    {hasPendingChanges && (
      <span className="text-xs text-amber-700" role="status">
        Changes not applied yet. Click Search.
      </span>
    )}
  </div>
);
