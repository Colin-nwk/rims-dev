import { useSyncExternalStore } from "react";

/**
 * Which page the user just asked for, until it is on screen.
 *
 * The router keeps showing the current page while the next page's code downloads, so without
 * this a click looks like it did nothing. The sidebar highlights the pending page straight away
 * and <NavigationProgress /> shows a bar at the top until the new page appears.
 */

let pendingPath: string | null = null;
let timeout: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

export function startNavigation(path: string): void {
  pendingPath = path;
  clearTimeout(timeout);
  // Never leave the bar running if a page fails to load (a first visit on a slow phone
  // connection can take well over 20 seconds).
  timeout = setTimeout(finishNavigation, 60000);
  emit();
}

export function finishNavigation(): void {
  if (pendingPath === null) return;
  pendingPath = null;
  clearTimeout(timeout);
  emit();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function usePendingNavigation(): string | null {
  return useSyncExternalStore(subscribe, () => pendingPath, () => null);
}
