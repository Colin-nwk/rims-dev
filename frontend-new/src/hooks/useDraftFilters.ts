import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

/** Drop empty values so "no filter" is always the same shape. */
function clean<T extends object>(filters: T): T {
  return Object.fromEntries(
    Object.entries(filters).filter(
      ([, value]) => value !== undefined && value !== null && value !== "",
    ),
  ) as T;
}

/** Key-order independent comparison key. */
function stableKey(filters: object): string {
  const entries = Object.entries(clean(filters)).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return JSON.stringify(entries);
}

/**
 * Holds filter edits locally until the user clicks Search.
 *
 * `applied` is what the page is currently filtered by; `draft` is what the controls
 * show while the user is still choosing. `submit` applies the draft (wire it to the
 * form's onSubmit so Enter works too). When the applied filters change from outside
 * (Reset, switching tabs) the draft follows.
 */
export function useDraftFilters<T extends object>(
  applied: T,
  apply: (next: T) => void,
) {
  const appliedKey = stableKey(applied);
  const [draft, setDraft] = useState<T>(() => clean(applied));

  useEffect(() => {
    setDraft(clean(applied));
    // appliedKey is the value-based identity of `applied`; depending on the object
    // itself would reset the draft whenever the parent re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedKey]);

  const hasPendingChanges = useMemo(
    () => stableKey(draft) !== appliedKey,
    [draft, appliedKey],
  );

  const submit = useCallback(
    (event?: FormEvent) => {
      event?.preventDefault();
      apply(clean(draft));
    },
    [apply, draft],
  );

  return { draft, setDraft, submit, hasPendingChanges };
}
