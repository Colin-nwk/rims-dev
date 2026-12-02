import { useEffect } from "react";

/**
 * Render inside <Formik> to report its dirty state to the page-level
 * unsaved-changes guard (see useUnsavedChangesGuard).
 */
export function DirtyReporter({
  dirty,
  onChange,
}: {
  dirty: boolean;
  onChange: (dirty: boolean) => void;
}) {
  useEffect(() => {
    onChange(dirty);
    return () => onChange(false);
  }, [dirty, onChange]);

  return null;
}
