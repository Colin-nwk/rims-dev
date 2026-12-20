/**
 * Download page code before it is needed, so moving between pages does not wait for it.
 *
 * - preloadRoute(path): when a pointer or finger lands on a menu link.
 * - preloadRoutesWhenIdle(paths): after sign-in, the pages in the user's menu, one at a time
 *   while the browser is idle. Skipped when the user has data saver on or is on 2G.
 *
 * routes/index.tsx registers each page; this file imports nothing from it, so the sidebar
 * can use it without an import loop.
 */

type Loader = () => Promise<unknown>;

const loaders = new Map<string, Loader>();
const started = new Set<string>();

export function registerPreloads(entries: Record<string, Loader>): void {
  Object.entries(entries).forEach(([path, load]) => loaders.set(path, load));
}

export function preloadRoute(path: string | undefined): void {
  if (!path || started.has(path)) return;
  const load = loaders.get(path);
  if (!load) return;
  started.add(path);
  void load();
}

type NetworkInformationLike = { saveData?: boolean; effectiveType?: string };

function connectionIsLimited(): boolean {
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike })
    .connection;
  if (!connection) return false;
  return Boolean(connection.saveData) || /(^|-)2g$/.test(connection.effectiveType ?? "");
}

const whenIdle = (callback: () => void) => {
  const idle = (window as Window & {
    requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
  }).requestIdleCallback;
  if (idle) idle(callback, { timeout: 3000 });
  else setTimeout(callback, 300);
};

export function preloadRoutesWhenIdle(paths: string[]): () => void {
  if (connectionIsLimited()) return () => {};

  let cancelled = false;
  const queue = [...new Set(paths)].filter((path) => loaders.has(path) && !started.has(path));

  const next = () => {
    if (cancelled) return;
    const path = queue.shift();
    if (!path) return;
    whenIdle(() => {
      if (cancelled) return;
      const load = loaders.get(path);
      if (!load || started.has(path)) return next();
      started.add(path);
      // One page at a time, so the downloads never compete with what the user is doing.
      void load().finally(next);
    });
  };

  // Let the page the user opened finish loading first.
  const timer = setTimeout(next, 1500);
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}
