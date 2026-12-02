interface UploadProgressBarProps {
  /** 0-100, or null when the upload size is unknown. */
  progress: number | null;
}

/** Upload progress shown in the form footer while a file is being sent. */
export function UploadProgressBar({ progress }: UploadProgressBarProps) {
  const isIndeterminate = progress === null;
  const label = isIndeterminate
    ? "Uploading…"
    : progress >= 100
      ? "Processing…"
      : `Uploading… ${progress}%`;

  return (
    <div className="space-y-1" role="status" aria-live="polite">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>{label}</span>
        {!isIndeterminate && <span>{progress}%</span>}
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isIndeterminate ? undefined : progress}
      >
        <div
          className={`h-full rounded-full bg-ncos-green-600 transition-all ${
            isIndeterminate ? "w-1/3 animate-pulse" : ""
          }`}
          style={isIndeterminate ? undefined : { width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
