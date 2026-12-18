import { useAuth } from "@/hooks/useAuthContext";
import { isStaffUser } from "@/lib/api/auth/types";
import { useChangeRequests } from "@/lib/api/change-requests";
import { useHelpDeskUnread } from "@/lib/api/complaints";
import { PERMISSIONS } from "@/lib/permissions";
import { NavItem } from "@/types";
import {
  ChartArea,
  FileBarChart,
  CheckSquare,
  FolderOpen,
  FolderOpenDot,
  HelpCircle,
  LayoutDashboard,
  MapPin,
  Shield,
  User,
  UserCog,
  Users,
} from "lucide-react";
import { useMemo } from "react";
import { ROUTES } from "./constants";
import { permissionsForRoute } from "./permissions";

export const mainNavItems: NavItem[] = [
  {
    name: "Dashboard",
    icon: <LayoutDashboard className="w-5 h-5" />,
    path: ROUTES.DASHBOARD,
  },
  {
    name: "Staff Directory",
    icon: <Users className="w-5 h-5" />,
    path: ROUTES.STAFF_DIRECTORY,
    requiredPermission: permissionsForRoute(ROUTES.STAFF_DIRECTORY),
    adminOnly: true,
  },
  {
    name: "Staff Postings",
    icon: <MapPin className="w-5 h-5" />,
    path: ROUTES.STAFF_POSTINGS,
    requiredPermission: permissionsForRoute(ROUTES.STAFF_POSTINGS),
    adminOnly: true,
  },
  {
    name: "Personnel Documents",
    icon: <FolderOpenDot className="w-5 h-5" />,
    path: ROUTES.PERSONNEL_DOCUMENTS,
    requiredPermission: permissionsForRoute(ROUTES.PERSONNEL_DOCUMENTS),
  },
  {
    name: "Qualifications",
    icon: <FolderOpen className="w-5 h-5" />,
    path: ROUTES.QUALIFICATIONS,
    requiredPermission: permissionsForRoute(ROUTES.QUALIFICATIONS),
  },
  {
    name: "Approvals",
    icon: <CheckSquare className="w-5 h-5" />,
    path: ROUTES.APPROVALS,
    requiredPermission: permissionsForRoute(ROUTES.APPROVALS),
    adminOnly: true,
  },
  {
    name: "Change Requests",
    icon: <CheckSquare className="w-5 h-5" />,
    path: ROUTES.CHANGE_REQUESTS,
    staffOnly: true,
  },
  {
    name: "Statistics",
    icon: <ChartArea className="w-5 h-5" />,
    path: ROUTES.STATISTICS,
    requiredPermission: permissionsForRoute(ROUTES.STATISTICS),
    adminOnly: true,
  },
  {
    name: "Staff Reports",
    icon: <FileBarChart className="w-5 h-5" />,
    path: ROUTES.STAFF_REPORTS,
    requiredPermission: permissionsForRoute(ROUTES.STAFF_REPORTS),
    adminOnly: true,
  },
  {
    name: "Help Desk",
    icon: <HelpCircle className="w-5 h-5" />,
    path: ROUTES.HELP_DESK,
    requiredPermission: permissionsForRoute(ROUTES.HELP_DESK),
  },
];

export const othersNavItems: NavItem[] = [
  {
    name: "Admin Users Directory",
    icon: <UserCog className="w-5 h-5" />,
    path: ROUTES.ADMIN_USERS_DIRECTORY,
    requiredPermission: permissionsForRoute(ROUTES.ADMIN_USERS_DIRECTORY),
    adminOnly: true,
  },
  {
    name: "Roles & Permissions",
    icon: <Shield className="w-5 h-5" />,
    path: ROUTES.ROLES_PERMISSIONS,
    requiredPermission: permissionsForRoute(ROUTES.ROLES_PERMISSIONS),
    adminOnly: true,
  },
  {
    name: "Profile",
    icon: <User className="w-5 h-5" />,
    path: ROUTES.PROFILE,
  },
];

/**
 * Hook that returns main navigation items with dynamic badge counts
 * - Admin users see total pending count on "Approvals"
 * - Staff users see their own pending count on "Change Requests"
 * - Everyone sees how many Help Desk tickets have messages they haven't read yet
 */
export function useMainNavItems(): NavItem[] {
  const { user, hasAnyPermission } = useAuth();
  const isStaff = user && isStaffUser(user);
  const staffServiceNo = isStaff ? user.service_no : undefined;
  const canSeeApprovals =
    !!user &&
    !isStaff &&
    hasAnyPermission([
      PERMISSIONS.CHANGE_REQUEST_VIEW,
      PERMISSIONS.CHANGE_REQUEST_VIEW_ALL,
    ]);

  // Admin: pending count from the same scoped list the Approvals page uses (one slim row + counts),
  // not the full dashboard. Staff never request admin figures.
  const { data: adminRequests } = useChangeRequests(
    { per_page: 1, summary: true, with_counts: true },
    { status: "PENDING" },
    // Saves refresh it at once (see queryClient); the poll only catches other people's requests.
    { enabled: canSeeApprovals, refetchInterval: 120_000 },
  );

  // Staff: fetch their own pending change requests
  // Only the total is used, so ask for one slim row
  const { data: staffRequests } = useChangeRequests(
    { per_page: 1, summary: true },
    { status: "PENDING", service_no: staffServiceNo },
    // Staff only see their own requests change when an admin decides: every 5 minutes is plenty.
    { enabled: !!staffServiceNo, refetchInterval: 300_000 },
  );

  // Tickets with replies the user hasn't seen (refreshes itself every 2 minutes)
  const { data: helpDeskUnread } = useHelpDeskUnread({ enabled: !!user });
  const helpDeskUnreadCount = helpDeskUnread ?? 0;

  // Admin sees total pending count
  const adminPendingCount = adminRequests?.status_counts?.PENDING ?? 0;

  // Staff sees only their own pending count
  const staffPendingCount = staffRequests?.total ?? 0;

  return useMemo(() => {
    return mainNavItems.map((item) => {
      // Add badge to Approvals (admin) with total pending count
      if (item.name === "Approvals" && adminPendingCount > 0) {
        return { ...item, badge: adminPendingCount };
      }
      // Add badge to Change Requests (staff) with their own pending count
      if (item.name === "Change Requests" && staffPendingCount > 0) {
        return { ...item, badge: staffPendingCount };
      }
      // Add badge to Help Desk with the number of tickets that have unread messages
      if (item.name === "Help Desk" && helpDeskUnreadCount > 0) {
        return { ...item, badge: helpDeskUnreadCount };
      }
      return item;
    });
  }, [adminPendingCount, staffPendingCount, helpDeskUnreadCount]);
}

/**
 * Hook that returns other navigation items (currently no badges needed)
 */
export function useOthersNavItems(): NavItem[] {
  return othersNavItems;
}
