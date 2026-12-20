import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const RELOADED_KEY = "lazy_page_reloaded";

/**
 * Load a page on first visit so it stays out of the main bundle (the login pages only
 * download what they need).
 *
 * After a new deploy, an open tab may ask for a page file that no longer exists. Instead of
 * showing an error, reload once to pick up the new files; a second failure is reported
 * normally so we never loop.
 */
const storage = {
  get: () => {
    try {
      return sessionStorage.getItem(RELOADED_KEY);
    } catch {
      // Storage blocked: report "already reloaded" so we never loop
      return "1";
    }
  },
  set: (value: string | null) => {
    try {
      if (value === null) sessionStorage.removeItem(RELOADED_KEY);
      else sessionStorage.setItem(RELOADED_KEY, value);
    } catch {
      /* storage unavailable */
    }
  },
};

export type LazyPage<T extends ComponentType<object>> = LazyExoticComponent<T> & {
  /** Start downloading the page's code without showing it (see routes/preload.ts). */
  preload: () => Promise<unknown>;
};

export function lazyPage<T extends ComponentType<object>>(
  factory: () => Promise<{ default: T }>,
): LazyPage<T> {
  // One download per page: a preload and the real visit share the same request.
  let pending: Promise<{ default: T }> | undefined;
  const load = () => {
    pending ??= factory().catch((error: unknown) => {
      pending = undefined; // let the visit retry (and reload after a deploy) itself
      throw error;
    });
    return pending;
  };

  const page = lazy(async () => {
    try {
      const module = await load();
      storage.set(null);
      return module;
    } catch (error) {
      if (!storage.get()) {
        storage.set("1");
        window.location.reload();
        // Keep React suspended while the page reloads.
        return new Promise<{ default: T }>(() => {});
      }
      throw error;
    }
  }) as LazyPage<T>;

  page.preload = () => load().catch(() => undefined);
  return page;
}
