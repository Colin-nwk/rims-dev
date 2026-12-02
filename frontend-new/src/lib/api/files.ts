import { useQuery } from "@tanstack/react-query";
import { apiClient } from "./apiClient";
import { getErrorMessage, getErrorStatus } from "./errors";
import type { ApiResponse } from "./types";

/**
 * Personnel documents and certificates are private. The API hands out short-lived
 * signed links (GET /file-links?path=...) to people allowed to see a file; the link then
 * works in <a href> and <img src> without the API token for about 30 minutes.
 */

const API_ORIGIN = (() => {
  try {
    return new URL(import.meta.env.VITE_API_URL, window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
})();

/** Refresh links well before the server's 30-minute expiry. */
const LINK_STALE_MS = 20 * 60 * 1000;

const cleanPath = (path: string) => path.replace(/^\/+/, "").replace(/^public\//, "");

/** Signed, absolute link for a stored file path (e.g. "staff/education/abc.pdf"). */
export async function getSignedFileUrl(path: string): Promise<string> {
  const response = await apiClient.get<ApiResponse<{ url: string }>>(
    "/file-links",
    { params: { path: cleanPath(path) } },
  );
  return new URL(response.data.data.url, API_ORIGIN).toString();
}

export const signedFileQueryKey = (path: string | null | undefined) =>
  ["file-link", path ? cleanPath(path) : null] as const;

/**
 * Signed link for showing a file inline (image previews, "View file" links).
 * `data` is undefined while loading; `isMissing` is true when the file no longer exists.
 */
export function useSignedFileUrl(
  path: string | null | undefined,
  enabled = true,
) {
  const query = useQuery({
    queryKey: signedFileQueryKey(path),
    queryFn: () => getSignedFileUrl(path as string),
    enabled: enabled && !!path,
    staleTime: LINK_STALE_MS,
    gcTime: LINK_STALE_MS,
    refetchOnWindowFocus: false,
    retry: false,
  });

  return {
    ...query,
    isMissing: getErrorStatus(query.error) === 404,
    isForbidden: getErrorStatus(query.error) === 403,
  };
}

/** True when a stored path (not a signed URL) is an image we can preview. */
export const isImagePath = (path: string | null | undefined) =>
  !!path && /\.(jpe?g|png|gif|webp)$/i.test(path.split("?")[0]);

/** Upper-case extension of a stored path, for labels ("PDF file"). */
export const fileExtensionOf = (path: string | null | undefined) =>
  path?.split("?")[0].split(".").pop()?.toUpperCase() ?? "";

/**
 * Open a private file in a new tab.
 *
 * The tab is opened synchronously (inside the click) so popup blockers allow it, then
 * pointed at the signed link once it arrives. Returns an error message on failure.
 */
export async function openProtectedFile(path: string): Promise<string | null> {
  const tab = window.open("", "_blank");
  try {
    const url = await getSignedFileUrl(path);
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else {
      window.location.assign(url);
    }
    return null;
  } catch (error) {
    tab?.close();
    return getErrorStatus(error) === 404
      ? "The file could not be found. It may have been removed."
      : getErrorMessage(error, "The file could not be opened. Please try again.");
  }
}
