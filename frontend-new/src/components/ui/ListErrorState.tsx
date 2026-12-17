import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/api/errors";

interface ListErrorStateProps {
  error: unknown;
  onRetry: () => void;
  isRetrying?: boolean;
  /** What failed to load, e.g. "postings". */
  subject?: string;
}

/**
 * Shown instead of an empty table when a list request fails, so "no results" and
 * "couldn't load" never look the same.
 */
export const ListErrorState: React.FC<ListErrorStateProps> = ({
  error,
  onRetry,
  isRetrying = false,
  subject = "records",
}) => (
  <div
    role="alert"
    className="flex flex-col items-center gap-3 px-6 py-12 text-center bg-white border border-red-200 rounded-xl"
  >
    <div className="p-3 rounded-full bg-red-50">
      <AlertTriangle className="w-6 h-6 text-red-600" />
    </div>
    <div>
      <p className="font-semibold text-slate-900">
        We couldn't load the {subject}.
      </p>
      <p className="mt-1 text-sm text-slate-600">
        {getErrorMessage(error, "Something went wrong. Please try again.")}
      </p>
    </div>
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onRetry}
      disabled={isRetrying}
    >
      <RefreshCw className={`w-4 h-4 mr-1.5 ${isRetrying ? "animate-spin" : ""}`} />
      {isRetrying ? "Retrying…" : "Try again"}
    </Button>
  </div>
);
