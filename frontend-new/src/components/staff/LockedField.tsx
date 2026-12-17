import React from "react";
import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { ROUTES } from "@/routes/constants";

export interface LockedFieldProps {
  /** When false the children render untouched. */
  locked: boolean;
  /** Field label, used to pre-fill the request to the administrator. */
  label?: string;
  children: React.ReactNode;
}

/**
 * Wraps a read-only form field. Disabled inputs swallow clicks and taps, so a transparent
 * layer sits on top and, when pressed, explains that the field can't be edited and offers a
 * shortcut to ask the administrator for the change (works with mouse, touch and keyboard).
 */
export const LockedField: React.FC<LockedFieldProps> = ({
  locked,
  label,
  children,
}) => {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event instanceof MouseEvent || event instanceof TouchEvent) {
        if (ref.current?.contains(event.target as Node)) return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!locked) return <>{children}</>;

  const subject = `Profile update request: ${label ?? "my details"}`;
  const requestUrl = `${ROUTES.HELP_DESK}?new=1&category=${encodeURIComponent("Profile Update")}&subject=${encodeURIComponent(subject)}`;
  const message = "You are not permitted to edit this field.";

  return (
    <div ref={ref} className="relative">
      <div className="opacity-90">{children}</div>
      <button
        type="button"
        title={`${message} Send a request to the administrator if it needs to be changed.`}
        aria-label={`${label ?? "This field"} is locked. ${message}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="absolute inset-0 z-10 cursor-not-allowed rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      />
      {open && (
        <div
          role="status"
          className="absolute left-0 right-0 top-full z-20 mt-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs shadow-lg sm:right-auto sm:w-72"
        >
          <p className="flex items-start gap-1.5 font-medium text-amber-900">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {message}
          </p>
          <p className="mt-1 text-amber-800">
            If it is wrong or needs to be updated, send a request to the
            administrator.
          </p>
          <Link
            to={requestUrl}
            className="mt-2 inline-flex rounded-md bg-amber-600 px-2.5 py-1.5 font-semibold text-white hover:bg-amber-700"
          >
            Request a change
          </Link>
        </div>
      )}
    </div>
  );
};
