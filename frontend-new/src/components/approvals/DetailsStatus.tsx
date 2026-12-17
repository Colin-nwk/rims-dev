import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DetailsState } from "./detailsState";

export const DetailsStatus: React.FC<{ state: DetailsState }> = ({ state }) => {
  if (state.error) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-3 p-6 text-center border rounded-lg border-red-200 bg-red-50"
      >
        <AlertCircle className="w-6 h-6 text-red-500" />
        <p className="text-sm text-red-700">{state.error}</p>
        <Button size="sm" variant="outline" onClick={state.onRetry}>
          <RefreshCw className="w-4 h-4 mr-1.5" />
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div
      className="p-4 space-y-3 border rounded-lg border-slate-200 bg-slate-50"
      aria-busy="true"
      aria-label="Loading request details"
    >
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex items-center gap-3 animate-pulse">
          <div className="w-28 h-3 rounded bg-slate-200" />
          <div className="flex-1 h-3 rounded bg-slate-200" />
        </div>
      ))}
    </div>
  );
};
