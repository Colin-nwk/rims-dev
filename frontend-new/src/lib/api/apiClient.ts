import axios, {
  AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from "axios";
import type { ApiError } from "./types";

const BASE_URL = import.meta.env.VITE_API_URL;

// Create Axios instance
const apiClient: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  withCredentials: true,
  // Give up on requests that hang instead of spinning forever (uploads included).
  timeout: 60_000,
});

/** Dispatched on window when the API answers 403, so permissions can be reloaded. */
export const PERMISSIONS_STALE_EVENT = "auth:permissions-stale";
const STALE_EVENT_THROTTLE_MS = 10_000;
let lastStaleEventAt = 0;

/** Dispatched on window when a signed-in request answers 401 (session expired). */
export const SESSION_EXPIRED_EVENT = "auth:session-expired";
/** Page to return to after signing in again. */
export const RETURN_AFTER_LOGIN_KEY = "return_after_login";
let sessionExpiredNotified = false;

/**
 * Where to go after signing in: the page the session expired on (once), or the
 * dashboard. Only same-site paths are accepted.
 */
export const takeReturnAfterLogin = (fallback = "/dashboard"): string => {
  const target = sessionStorage.getItem(RETURN_AFTER_LOGIN_KEY);
  sessionStorage.removeItem(RETURN_AFTER_LOGIN_KEY);
  const isSafePath =
    !!target &&
    target.startsWith("/") &&
    !target.startsWith("//") &&
    !target.includes("login");
  return isSafePath ? target : fallback;
};

// Request interceptor - inject auth token
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = localStorage.getItem("auth_token");
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Response interceptor - handle errors
apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiError>) => {
    // Cancelled requests (e.g. a newer search replaced this one) are not errors
    if (axios.isCancel(error)) {
      return Promise.reject(error);
    }

    // Handle 401 on a signed-in request: the session expired. Keep the current page
    // (so unsaved work isn't wiped) and let the app ask the user to sign in again.
    // The stale token is cleared when they choose "Sign in again"; clearing it here
    // would make the route guards redirect immediately.
    const sentToken = !!error.config?.headers?.Authorization;
    if (error.response?.status === 401 && sentToken) {
      if (!sessionExpiredNotified) {
        sessionExpiredNotified = true;
        sessionStorage.setItem(
          RETURN_AFTER_LOGIN_KEY,
          window.location.pathname + window.location.search,
        );
        window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
      }
    }

    // No response at all: timeout or network failure, not a server error
    if (!error.response) {
      const timedOut = error.code === "ECONNABORTED" || error.code === "ETIMEDOUT";
      const networkError: ApiError = {
        message: timedOut
          ? "The request took too long. Please check your connection and try again."
          : "Unable to reach the server. Please check your internet connection and try again.",
        status: 0,
      };
      return Promise.reject(networkError);
    }

    // Handle 403 - permissions may have changed; ask the app to refresh (throttled)
    if (error.response?.status === 403) {
      const now = Date.now();
      if (now - lastStaleEventAt > STALE_EVENT_THROTTLE_MS) {
        lastStaleEventAt = now;
        window.dispatchEvent(new Event(PERMISSIONS_STALE_EVENT));
      }
    }

    // The web server rejects oversized uploads before Laravel runs (HTML body, no message)
    if (error.response?.status === 413) {
      return Promise.reject({
        message:
          "The file is too large to upload. Please choose a smaller file and try again.",
        status: 413,
      } satisfies ApiError);
    }

    // Format error for consistent handling. Downloads use responseType "blob", so
    // their JSON error body arrives as a Blob and has to be read first.
    const toApiError = (data?: Partial<ApiError>): ApiError => ({
      message:
        (error.response?.status === 429 &&
        (!data?.message || data.message === "Too Many Attempts.")
          ? "Too many requests. Please wait a minute and try again."
          : data?.message) ||
        error.message ||
        "An error occurred",
      errors: data?.errors,
      status: error.response?.status || 500,
    });

    const body: unknown = error.response?.data;
    if (body instanceof Blob) {
      return readBlobJson(body).then((data) => Promise.reject(toApiError(data)));
    }

    return Promise.reject(toApiError(error.response?.data));
  },
);

/** JSON error body of a blob response, or undefined when it is not JSON. */
async function readBlobJson(blob: Blob): Promise<Partial<ApiError> | undefined> {
  try {
    return JSON.parse(await blob.text()) as Partial<ApiError>;
  } catch {
    return undefined;
  }
}

// Helper to get full URL for uploaded files
// Pass updatedAt timestamp to bust browser cache when file changes
export const getFileUrl = (path: string | null | undefined, updatedAt?: string | null): string => {
  if (!path) return "";

  // If already a full URL, return as is
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }

  // Get base URL without /api/v1
  const baseUrl = BASE_URL.replace("/api/v1", "");

  // Remove leading "public/" if present (legacy data compatibility)
  const cleanPath = path.replace(/^public\//, "");

  // Uploads are served through the API (works with local disk and R2)
  // instead of the /storage symlink.
  const servedViaApi = ["photos/", "education/", "staff/education/", "staff/documents/"]
    .some((prefix) => cleanPath.startsWith(prefix));
  let url = cleanPath.startsWith("photos/")
    ? `${BASE_URL}/staff/photo/${cleanPath}`
    : servedViaApi
      ? `${BASE_URL}/files/${cleanPath}`
      : `${baseUrl}/storage/${cleanPath}`;

  if (updatedAt) {
    // Use the updated_at timestamp as cache buster
    const cacheBuster = new Date(updatedAt).getTime();
    url += `?v=${cacheBuster}`;
  }

  return url;
};

/**
 * Small, cached version of a staff photo for avatars and table rows.
 * The server generates the thumbnail once; falls back to the original for other files.
 */
export const getPhotoThumbUrl = (
  path: string | null | undefined,
  updatedAt?: string | null,
  width: 64 | 96 | 128 | 160 | 256 = 96,
): string => {
  const url = getFileUrl(path, updatedAt);
  if (!url || !url.includes("/staff/photo/")) return url;
  return `${url}${url.includes("?") ? "&" : "?"}w=${width}`;
};

export { apiClient };
