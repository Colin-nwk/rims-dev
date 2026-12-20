import { Suspense } from "react";
import { Navigate } from "react-router-dom";
import { StatisticsPageSkeleton } from "@/components/statistics/ChartSkeleton";
import { PageLoader } from "@/components/ui/PageLoader";
import {
  ProtectedRoute,
  GuestRoute,
  AdminOnlyRoute,
  StaffOnlyRoute,
  RequirePermission,
} from "./guards";
import { ROUTES } from "./constants";
import { lazyPage } from "./lazyPage";
import { registerPreloads } from "./preload";

// Sign-in pages load immediately: they are small and are where every visit starts.
import AdminLogin from "@/pages/auth/AdminLogin";
import StaffLogin from "@/pages/auth/StaffLogin";
import Register from "@/pages/auth/Register";
import HealthCheck from "@/pages/HealthCheck";
import NotFound from "@/pages/NotFound";

// Everything else is downloaded on first visit, keeping it out of the sign-in bundle.
const PublicComplaint = lazyPage(() => import("@/pages/auth/Complaint"));
const StaffProfile = lazyPage(() => import("@/pages/staff/StaffProfile"));
const Statistics = lazyPage(() => import("@/pages/Statistics"));
const DashboardRouter = lazyPage(() => import("@/pages/Dashboard/DashboardRouter"));
const QualificationsRouter = lazyPage(() => import("@/pages/Qualifications/QualificationsRouter"));
const PersonnelDocumentsRouter = lazyPage(() => import("@/pages/PersonnelDocuments/PersonnelDocumentsRouter"));
const Complaints = lazyPage(() => import("@/pages/Complaints"));
const StaffDirectory = lazyPage(() => import("@/pages/staff/StaffDirectory"));
const CreateStaffFormPage = lazyPage(() => import("@/pages/staff/CreateStaffFormPage"));
const EditStaffFormPage = lazyPage(() => import("@/pages/staff/EditStaffFormPage"));
const StaffViewPage = lazyPage(() => import("@/pages/staff/StaffViewPage"));
const CareerHistoryView = lazyPage(() => import("@/pages/staff/CareerHistoryView"));
const CareerHistoryCreate = lazyPage(() => import("@/pages/staff/CareerHistoryCreate"));
const AdminUsers = lazyPage(() => import("@/pages/AdminUsers"));
const Approvals = lazyPage(() => import("@/pages/Approvals"));
const ChangeRequests = lazyPage(() => import("@/pages/ChangeRequests"));
const StaffReports = lazyPage(() => import("@/pages/StaffReports"));
const RolesPermissions = lazyPage(() => import("@/pages/RolesPermissions"));
const Profile = lazyPage(() => import("@/pages/Profile"));
const StaffPostings = lazyPage(() => import("@/pages/StaffPostings"));

// Pages the menu can preload (on hover/tap, and in the background after sign-in).
registerPreloads({
  [ROUTES.DASHBOARD]: DashboardRouter.preload,
  [ROUTES.QUALIFICATIONS]: QualificationsRouter.preload,
  [ROUTES.PERSONNEL_DOCUMENTS]: PersonnelDocumentsRouter.preload,
  [ROUTES.HELP_DESK]: Complaints.preload,
  [ROUTES.PROFILE]: Profile.preload,
  [ROUTES.PROFILE_EDIT]: EditStaffFormPage.preload,
  [ROUTES.CHANGE_REQUESTS]: ChangeRequests.preload,
  [ROUTES.STAFF_DIRECTORY]: StaffDirectory.preload,
  [ROUTES.STAFF_POSTINGS]: StaffPostings.preload,
  [ROUTES.STAFF_ADD]: CreateStaffFormPage.preload,
  [ROUTES.ADMIN_USERS_DIRECTORY]: AdminUsers.preload,
  [ROUTES.APPROVALS]: Approvals.preload,
  [ROUTES.STATISTICS]: Statistics.preload,
  [ROUTES.STAFF_REPORTS]: StaffReports.preload,
  [ROUTES.ROLES_PERMISSIONS]: RolesPermissions.preload,
});

export const routes = [
  // Public routes - (no auth or redirection required)
  {
    path: "/health",
    element: <HealthCheck />,
  },
  {
    path: ROUTES.STAFF_PROFILE,
    element: (
      <Suspense fallback={<PageLoader fullScreen />}>
        <StaffProfile />
      </Suspense>
    ),
  },
  {
    path: ROUTES.PUBLIC_COMPLAINT,
    element: (
      <Suspense fallback={<PageLoader fullScreen />}>
        <PublicComplaint />
      </Suspense>
    ),
  },

  // Guest routes - redirect to dashboard if already authenticated
  {
    element: <GuestRoute />,
    children: [
      {
        path: ROUTES.ADMIN_LOGIN,
        element: <AdminLogin />,
      },
      {
        path: ROUTES.STAFF_LOGIN,
        element: <StaffLogin />,
      },
      {
        path: ROUTES.CONFIRM_SERVICE_NUMBER,
        element: <Register />,
      },
    ],
  },

  // Protected routes - require authentication
  {
    element: <ProtectedRoute />,
    children: [
      // Dashboard - renders appropriate dashboard based on user type
      {
        path: ROUTES.DASHBOARD,
        element: <DashboardRouter />,
      },
      // Routes accessible to all authenticated users
      {
        path: ROUTES.QUALIFICATIONS,
        element: (
          <RequirePermission path={ROUTES.QUALIFICATIONS}>
            <QualificationsRouter />
          </RequirePermission>
        ),
      },
      {
        path: ROUTES.PERSONNEL_DOCUMENTS,
        element: (
          <RequirePermission path={ROUTES.PERSONNEL_DOCUMENTS}>
            <PersonnelDocumentsRouter />
          </RequirePermission>
        ),
      },
      {
        path: ROUTES.HELP_DESK,
        element: (
          <RequirePermission path={ROUTES.HELP_DESK}>
            <Complaints />
          </RequirePermission>
        ),
      },
      {
        path: ROUTES.PROFILE,
        element: <Profile />,
      },
      {
        path: ROUTES.PROFILE_EDIT,
        element: <EditStaffFormPage />,
      },
      // Staff-only routes. An admin opening a staff's "My change requests" link lands on
      // Approvals, the admin view of the same requests.
      {
        element: <StaffOnlyRoute redirectTo={ROUTES.APPROVALS} />,
        children: [
          {
            path: ROUTES.CHANGE_REQUESTS,
            element: <ChangeRequests />,
          },
        ],
      },
      // Admin-only routes - staff users will be redirected to dashboard
      {
        element: <AdminOnlyRoute />,
        children: [
          {
            path: ROUTES.STAFF_DIRECTORY,
            element: (
              <RequirePermission path={ROUTES.STAFF_DIRECTORY}>
                <StaffDirectory />
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.STAFF_POSTINGS,
            element: (
              <RequirePermission path={ROUTES.STAFF_POSTINGS}>
                <StaffPostings />
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.STAFF_ADD,
            element: (
              <RequirePermission path={ROUTES.STAFF_ADD}>
                <CreateStaffFormPage />
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.STAFF_EDIT,
            element: (
              <RequirePermission path={ROUTES.STAFF_EDIT}>
                <EditStaffFormPage />
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.STAFF_VIEW,
            element: (
              <RequirePermission path={ROUTES.STAFF_VIEW}>
                <StaffViewPage />
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.CAREER_HISTORY_VIEW,
            element: (
              <RequirePermission path={ROUTES.CAREER_HISTORY_VIEW}>
                <CareerHistoryView />
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.CAREER_HISTORY_CREATE,
            element: (
              <RequirePermission path={ROUTES.CAREER_HISTORY_CREATE}>
                <CareerHistoryCreate />
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.ADMIN_USERS_DIRECTORY,
            element: (
              <RequirePermission path={ROUTES.ADMIN_USERS_DIRECTORY}>
                <AdminUsers />
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.APPROVALS,
            element: (
              <RequirePermission path={ROUTES.APPROVALS}>
                <Approvals />
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.STATISTICS,
            element: (
              <RequirePermission path={ROUTES.STATISTICS}>
                <Suspense
                  fallback={
                    <div className="mx-auto max-w-7xl p-4">
                      <StatisticsPageSkeleton />
                    </div>
                  }
                >
                  <Statistics />
                </Suspense>
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.STAFF_REPORTS,
            element: (
              <RequirePermission path={ROUTES.STAFF_REPORTS}>
                <StaffReports />
              </RequirePermission>
            ),
          },
          {
            path: ROUTES.ROLES_PERMISSIONS,
            element: (
              <RequirePermission path={ROUTES.ROLES_PERMISSIONS}>
                <RolesPermissions />
              </RequirePermission>
            ),
          },
        ],
      },
    ],
  },

  // Default redirect - send to dashboard
  {
    path: "/",
    element: <Navigate to={ROUTES.DASHBOARD} replace />,
  },

  // 404 Not Found - public route
  {
    path: "*",
    element: <NotFound />,
  },
];
