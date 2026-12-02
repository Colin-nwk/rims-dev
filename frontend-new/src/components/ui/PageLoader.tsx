/**
 * Shown while a page's code is being downloaded.
 */
export function PageLoader({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center justify-center ${
        fullScreen ? "min-h-screen bg-slate-50" : "min-h-[40vh]"
      }`}
    >
      <div className="flex flex-col items-center gap-3">
        <div className="w-10 h-10 border-4 rounded-full border-ncos-green-200 animate-spin border-t-ncos-green-900" />
        <p className="text-sm text-slate-600">Loading…</p>
      </div>
    </div>
  );
}
