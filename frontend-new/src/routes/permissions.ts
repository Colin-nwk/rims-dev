import { PERMISSIONS as P } from "@/lib/permissions";
import { ROUTES } from "./constants";

/**
 * Permissions an administrator needs to open a page (any one is enough). They match the
 * "view" permission the backend checks on the page's main API, so a page that would only
 * return 403 is hidden from the sidebar and cannot be opened by typing its URL.
 *
 * Staff members only ever see their own records on the shared pages, so these rules apply
 * to administrator accounts. Pages that are not listed are open to every signed-in user.
 */
export const ROUTE_PERMISSIONS: Record<string, string[]> = {
  [ROUTES.STAFF_DIRECTORY]: [P.STAFF_VIEW],
  [ROUTES.STAFF_ADD]: [P.STAFF_CREATE],
  [ROUTES.STAFF_EDIT]: [P.STAFF_EDIT],
  [ROUTES.STAFF_VIEW]: [P.STAFF_VIEW],
  [ROUTES.CAREER_HISTORY_VIEW]: [P.STAFF_VIEW],
  [ROUTES.CAREER_HISTORY_CREATE]: [P.STAFF_EDIT],
  [ROUTES.STAFF_POSTINGS]: [P.STAFF_POSTING_VIEW],
  [ROUTES.PERSONNEL_DOCUMENTS]: [P.STAFF_DOCUMENT_VIEW],
  [ROUTES.QUALIFICATIONS]: [P.STAFF_EDUCATION_VIEW],
  [ROUTES.APPROVALS]: [P.CHANGE_REQUEST_VIEW, P.CHANGE_REQUEST_VIEW_ALL],
  [ROUTES.STATISTICS]: [P.STAFF_VIEW],
  [ROUTES.STAFF_REPORTS]: [P.REPORT_VIEW],
  [ROUTES.HELP_DESK]: [P.COMPLAINT_VIEW, P.COMPLAINT_CREATE],
  [ROUTES.ADMIN_USERS_DIRECTORY]: [P.USER_VIEW],
  [ROUTES.ROLES_PERMISSIONS]: [P.ROLE_VIEW],
};

export const permissionsForRoute = (path?: string): string[] | undefined =>
  path ? ROUTE_PERMISSIONS[path] : undefined;
