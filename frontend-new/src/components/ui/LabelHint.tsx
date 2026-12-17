import React from "react";
import { Info } from "lucide-react";

interface LabelHintProps {
  /** The explanation shown in the popover. */
  hint: string;
  children: React.ReactNode;
}

/**
 * Label text with an explanation popover.
 * Opens on hover and keyboard focus (desktop) and toggles on tap (touch screens,
 * where the native `title` tooltip never appears). Tapping elsewhere closes it.
 */
export const LabelHint: React.FC<LabelHintProps> = ({ hint, children }) => {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLSpanElement>(null);
  const tooltipId = React.useId();

  React.useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <span
      ref={containerRef}
      className="relative inline-block"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="inline-flex items-center gap-1 text-left cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-ncos-green-500 rounded-sm"
      >
        <span className="underline decoration-dotted underline-offset-4">
          {children}
        </span>
        <Info className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
      </button>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute left-0 z-30 w-64 max-w-[80vw] px-3 py-2 mt-1.5 text-xs font-normal leading-snug text-left normal-case text-white rounded-lg shadow-lg top-full bg-slate-800"
        >
          {hint}
        </span>
      )}
    </span>
  );
};
