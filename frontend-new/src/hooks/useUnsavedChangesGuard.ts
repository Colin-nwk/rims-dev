import { useCallback, useEffect, useState } from "react";

const LEAVE_MESSAGE =
  "You have unsaved changes. Leave this page without saving?";

/**
 * Warns before unsaved form work is lost.
 *
 * - Closing/reloading the tab triggers the browser's own "Leave site?" prompt.
 * - `confirmLeave()` guards the page's own Back/Cancel buttons.
 *
 * (The app uses a plain BrowserRouter, which cannot intercept sidebar navigation.)
 * Pair with <DirtyReporter> inside the form to feed `setIsDirty`.
 */
export function useUnsavedChangesGuard() {
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    if (!isDirty) return;

    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [isDirty]);

  const confirmLeave = useCallback(
    () => !isDirty || window.confirm(LEAVE_MESSAGE),
    [isDirty],
  );

  return { setIsDirty, confirmLeave };
}
