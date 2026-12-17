import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import {
  Bell,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle,
  Clock,
  FileText,
  GraduationCap,
  HelpCircle,
  Loader2,
  RefreshCw,
  MapPin,
  MessageSquarePlus,
  Shield,
  Timer,
  User,
  UserPen,
  XCircle,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuthContext";
import {
  getDisplayName,
  getUserInitials,
  isStaffUser,
} from "@/lib/api/auth/types";
import { getPhotoThumbUrl } from "@/lib/api/apiClient";
import { useChangeRequests } from "@/lib/api/change-requests";
import { getErrorMessage } from "@/lib/api/errors";
import { useGenericData } from "@/lib/api/statistics";
import {
  POSTING_CATEGORY_LABELS,
  describePostingLocation,
} from "@/lib/helpers/postingLocation";
import {
  type CreateComplaintFormData,
  useCreateComplaint,
} from "@/lib/api/complaints";

import { NewComplaintModal } from "@/components/complaints";
import { ROUTES } from "@/routes/constants";

// Loading skeleton component
const DashboardSkeleton = () => (
  <div className="animate-pulse space-y-6">
    <div className="bg-slate-200 rounded-2xl h-40" />
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {[...Array(6)].map((_, i) => (
        <div key={i} className="h-32 bg-slate-200 rounded-xl" />
      ))}
    </div>
  </div>
);

const StaffDashboard = () => {
  const { user, isLoading: isAuthLoading } = useAuth();

  // Modal states
  const [isComplaintModalOpen, setIsComplaintModalOpen] = useState(false);

  // Get staff-specific data
  const staffUser = user && isStaffUser(user) ? user : null;
  const serviceNo = staffUser?.service_no;

  // Status counts only (one slim row + counts), the same query the
  // My Change Requests page uses, so both pages share the cached result.
  const changeRequestCounts = useChangeRequests(
    { per_page: 1, summary: true, with_counts: true },
    { service_no: serviceNo || "" },
    { enabled: !!serviceNo },
  );
  const counts = changeRequestCounts.data?.status_counts;

  // Lookups (cached app-wide) turn posting ids into names
  const { data: genericData } = useGenericData();

  // Mutations for quick actions
  const createComplaint = useCreateComplaint();

  const pendingRequests = counts?.PENDING ?? 0;
  const approvedRequests = counts?.APPROVED ?? 0;
  const rejectedRequests = counts?.REJECTED ?? 0;
  const totalRequests = counts?.all ?? 0;

  // Handle complaint submission
  const handleComplaintSubmit = async (data: CreateComplaintFormData) => {
    try {
      await createComplaint.mutateAsync(data);
      toast.success("Complaint submitted successfully!");
      setIsComplaintModalOpen(false);
    } catch (error) {
      // The modal also puts field errors on the matching inputs
      toast.error(getErrorMessage(error, "Your complaint could not be submitted."));
      throw error;
    }
  };

  // Format date helper
  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return "Not available";
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  // Loading state
  if (isAuthLoading) {
    return (
      <div className="mx-auto max-w-7xl">
        <DashboardSkeleton />
      </div>
    );
  }

  // No staff user
  if (!staffUser) {
    return (
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
          <User className="w-16 h-16 text-slate-300 mb-4" />
          <h2 className="text-xl font-semibold text-slate-700 mb-2">
            Staff Profile Required
          </h2>
          <p className="text-slate-500">
            Please log in with your staff account to access the dashboard.
          </p>
        </div>
      </div>
    );
  }

  const displayName = getDisplayName(staffUser);
  const initials = getUserInitials(staffUser);
  // A small thumbnail is enough for the 96px avatar
  const photoUrl = staffUser.photo
    ? getPhotoThumbUrl(staffUser.photo, staffUser.updated_at, 256)
    : null;
  const retirementInfo = staffUser.retirement_time_remaining;
  const postedToLabel = staffUser.posting_category
    ? POSTING_CATEGORY_LABELS[staffUser.posting_category]
    : null;
  const postingLocation =
    describePostingLocation(staffUser, genericData) || staffUser.station;
  const isRetired = retirementInfo?.status === "retired";
  const levelLabel =
    staffUser.level != null
      ? (genericData?.levels?.find(
          (level) => Number(level.level_number) === Number(staffUser.level),
        )?.level ?? `GL ${staffUser.level}`)
      : "-";

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Welcome Header Section */}
      <div className="bg-linear-to-br from-emerald-600 via-emerald-700 to-teal-800 rounded-2xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        {/* Decorative background elements */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full blur-3xl -mr-32 -mt-32" />
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-teal-500/10 rounded-full blur-2xl -ml-24 -mb-24" />

        <div className="relative flex flex-col sm:flex-row items-center gap-6">
          {/* Avatar */}
          <div className="relative shrink-0">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white p-1 shadow-2xl ring-2 ring-white/10">
              {photoUrl ? (
                <>
                  <img
                    src={photoUrl}
                    alt={displayName}
                    className="w-full h-full rounded-xl object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      const fallback = e.currentTarget.nextElementSibling;
                      if (fallback)
                        (fallback as HTMLElement).style.display = "flex";
                    }}
                  />
                  <div className="hidden w-full h-full rounded-xl bg-linear-to-br from-emerald-100 to-teal-100 items-center justify-center">
                    <span className="text-2xl sm:text-3xl font-bold text-emerald-700">
                      {initials}
                    </span>
                  </div>
                </>
              ) : (
                <div className="w-full h-full rounded-xl bg-linear-to-br from-emerald-100 to-teal-100 flex items-center justify-center">
                  <span className="text-2xl sm:text-3xl font-bold text-emerald-700">
                    {initials}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* User info */}
          <div className="text-center sm:text-left flex-1 min-w-0">
            <div className="mb-1">
              <span className="text-xs sm:text-sm font-medium text-emerald-200 uppercase tracking-wider">
                Welcome back
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white mb-2 truncate">
              {displayName}
            </h1>
            <p className="text-emerald-100/90 text-sm sm:text-base mb-4 truncate flex items-center justify-center sm:justify-start gap-2">
              <User className="w-4 h-4" />
              {staffUser.email || staffUser.service_no}
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium bg-white/15 backdrop-blur-sm text-white border border-white/20 shadow-lg">
                <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                {staffUser.present_rank_name || "Staff"}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium bg-white/15 backdrop-blur-sm text-white border border-white/20 shadow-lg">
                <Briefcase className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                {staffUser.service_no}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column - Notifications & Quick Actions */}
        <div className="lg:col-span-2 space-y-6">
          {/* Change Request Notifications Card */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-3 rounded-xl bg-linear-to-br from-indigo-500 to-indigo-600 shadow-lg">
                <Bell className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
              </div>
              <div>
                <h2 className="text-lg sm:text-xl font-semibold text-slate-800">
                  My Change Requests
                </h2>
                <p className="text-sm text-slate-500">
                  Updates on your submitted requests
                </p>
              </div>
            </div>

            {changeRequestCounts.isError ? (
              <div
                role="alert"
                className="flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50 py-6 text-center text-sm text-red-700"
              >
                <p>
                  {getErrorMessage(
                    changeRequestCounts.error,
                    "Your change requests could not be loaded.",
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => changeRequestCounts.refetch()}
                  disabled={changeRequestCounts.isFetching}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${changeRequestCounts.isFetching ? "animate-spin" : ""}`}
                  />
                  Try again
                </button>
              </div>
            ) : changeRequestCounts.isPending ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
              </div>
            ) : totalRequests === 0 ? (
              <div className="text-center py-8">
                <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500">No change requests yet</p>
                <p className="text-sm text-slate-400 mt-1">
                  Your profile updates and requests will appear here
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Pending */}
                <Link
                  to={`${ROUTES.CHANGE_REQUESTS}?status=pending`}
                  className="group p-4 rounded-xl bg-amber-50 border border-amber-200 block text-left transition-all duration-300 hover:shadow-lg hover:border-amber-400 hover:bg-amber-100 hover:scale-[1.02] active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-amber-500 group-hover:bg-amber-600 transition-colors">
                        <Clock className="w-4 h-4 text-white" />
                      </div>
                      <span className="text-sm font-medium text-slate-600 group-hover:text-slate-800">
                        Pending
                      </span>
                    </div>
                    <span className="text-xs text-amber-600 opacity-0 group-hover:opacity-100 transition-opacity font-medium">
                      View &rarr;
                    </span>
                  </div>
                  <p className="text-2xl sm:text-3xl font-bold text-amber-600 group-hover:text-amber-700">
                    {pendingRequests}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 group-hover:text-slate-600">
                    Awaiting approval
                  </p>
                </Link>

                {/* Approved */}
                <Link
                  to={`${ROUTES.CHANGE_REQUESTS}?status=approved`}
                  className="group p-4 rounded-xl bg-emerald-50 border border-emerald-200 block text-left transition-all duration-300 hover:shadow-lg hover:border-emerald-400 hover:bg-emerald-100 hover:scale-[1.02] active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-emerald-500 group-hover:bg-emerald-600 transition-colors">
                        <CheckCircle className="w-4 h-4 text-white" />
                      </div>
                      <span className="text-sm font-medium text-slate-600 group-hover:text-slate-800">
                        Approved
                      </span>
                    </div>
                    <span className="text-xs text-emerald-600 opacity-0 group-hover:opacity-100 transition-opacity font-medium">
                      View &rarr;
                    </span>
                  </div>
                  <p className="text-2xl sm:text-3xl font-bold text-emerald-600 group-hover:text-emerald-700">
                    {approvedRequests}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 group-hover:text-slate-600">
                    Successfully processed
                  </p>
                </Link>

                {/* Rejected */}
                <Link
                  to={`${ROUTES.CHANGE_REQUESTS}?status=rejected`}
                  className="group p-4 rounded-xl bg-red-50 border border-red-200 block text-left transition-all duration-300 hover:shadow-lg hover:border-red-400 hover:bg-red-100 hover:scale-[1.02] active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-red-500 group-hover:bg-red-600 transition-colors">
                        <XCircle className="w-4 h-4 text-white" />
                      </div>
                      <span className="text-sm font-medium text-slate-600 group-hover:text-slate-800">
                        Rejected
                      </span>
                    </div>
                    <span className="text-xs text-red-600 opacity-0 group-hover:opacity-100 transition-opacity font-medium">
                      View &rarr;
                    </span>
                  </div>
                  <p className="text-2xl sm:text-3xl font-bold text-red-600 group-hover:text-red-700">
                    {rejectedRequests}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 group-hover:text-slate-600">
                    Review feedback
                  </p>
                </Link>
              </div>
            )}
          </div>

          {/* Quick Actions Grid */}
          <div>
            <h2 className="text-lg font-semibold text-slate-800 mb-4">
              Quick Actions
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              {/* View Profile */}
              <Link
                to={ROUTES.PROFILE_EDIT}
                className="group block p-3 sm:p-4 bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md hover:border-blue-300 transition-all duration-300 text-left"
              >
                <div className="p-2 sm:p-3 rounded-xl bg-blue-100 text-blue-600 w-fit mb-2 sm:mb-3 group-hover:bg-blue-500 group-hover:text-white transition-colors">
                  <UserPen className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <p className="text-xs sm:text-sm font-semibold text-slate-700">
                  Edit Profile
                </p>
                <p className="text-xs text-slate-500 mt-0.5 hidden sm:block">
                  Manage your information
                </p>
              </Link>

              {/* View Qualifications */}
              <Link
                to={ROUTES.QUALIFICATIONS}
                className="group block p-3 sm:p-4 bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md hover:border-purple-300 transition-all duration-300 text-left"
              >
                <div className="p-2 sm:p-3 rounded-xl bg-purple-100 text-purple-600 w-fit mb-2 sm:mb-3 group-hover:bg-purple-500 group-hover:text-white transition-colors">
                  <GraduationCap className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <p className="text-xs sm:text-sm font-semibold text-slate-700">
                  View Qualifications
                </p>
                <p className="text-xs text-slate-500 mt-0.5 hidden sm:block">
                  Manage credentials
                </p>
              </Link>

              {/* Make Complaint */}
              <button
                onClick={() => setIsComplaintModalOpen(true)}
                className="group block p-3 sm:p-4 bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md hover:border-amber-300 transition-all duration-300 text-left"
              >
                <div className="p-2 sm:p-3 rounded-xl bg-amber-100 text-amber-600 w-fit mb-2 sm:mb-3 group-hover:bg-amber-500 group-hover:text-white transition-colors">
                  <MessageSquarePlus className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <p className="text-xs sm:text-sm font-semibold text-slate-700">
                  New Complaint
                </p>
                <p className="text-xs text-slate-500 mt-0.5 hidden sm:block">
                  Submit a ticket
                </p>
              </button>

              {/* View Help Desk */}
              <Link
                to={ROUTES.HELP_DESK}
                className="group block p-3 sm:p-4 bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md hover:border-teal-300 transition-all duration-300 text-left"
              >
                <div className="p-2 sm:p-3 rounded-xl bg-teal-100 text-teal-600 w-fit mb-2 sm:mb-3 group-hover:bg-teal-500 group-hover:text-white transition-colors">
                  <HelpCircle className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <p className="text-xs sm:text-sm font-semibold text-slate-700">
                  Help Desk
                </p>
                <p className="text-xs text-slate-500 mt-0.5 hidden sm:block">
                  View your tickets
                </p>
              </Link>
            </div>
          </div>
        </div>

        {/* Right Column - Info Cards */}
        <div className="space-y-4">
          {/* Service Start Date Card */}
          <div className="bg-linear-to-br from-blue-50 to-blue-100 rounded-xl p-4 sm:p-5 border border-blue-200">
            <div className="flex items-start gap-3 sm:gap-4">
              <div className="p-2 sm:p-3 rounded-xl bg-linear-to-br from-blue-500 to-blue-600 shadow-md shrink-0">
                <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                  Service Start Date
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-800 mt-1 truncate">
                  {formatDate(staffUser.date_of_first_appointment)}
                </p>
              </div>
            </div>
          </div>

          {/* Present Command Card */}
          <div className="bg-linear-to-br from-emerald-50 to-emerald-100 rounded-xl p-4 sm:p-5 border border-emerald-200">
            <div className="flex items-start gap-3 sm:gap-4">
              <div className="p-2 sm:p-3 rounded-xl bg-linear-to-br from-emerald-500 to-emerald-600 shadow-md shrink-0">
                <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                  Posted To
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-800 mt-1 truncate">
                  {postedToLabel || "Not assigned"}
                </p>
              </div>
            </div>
          </div>

          {/* Assigned Location Card */}
          <div className="bg-linear-to-br from-purple-50 to-purple-100 rounded-xl p-4 sm:p-5 border border-purple-200">
            <div className="flex items-start gap-3 sm:gap-4">
              <div className="p-2 sm:p-3 rounded-xl bg-linear-to-br from-purple-500 to-purple-600 shadow-md shrink-0">
                <MapPin className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                  Current Posting
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-800 mt-1 truncate">
                  {postingLocation || "Not assigned"}
                </p>
              </div>
            </div>
          </div>

          {/* Level & Step Card */}
          <div className="bg-linear-to-br from-amber-50 to-amber-100 rounded-xl p-4 sm:p-5 border border-amber-200">
            <div className="flex items-start gap-3 sm:gap-4">
              <div className="p-2 sm:p-3 rounded-xl bg-linear-to-br from-amber-500 to-amber-600 shadow-md shrink-0">
                <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                  Level & Step
                </p>
                <p className="text-base sm:text-lg font-bold text-slate-800 mt-1">
                  {levelLabel}, Step {staffUser.step ?? "-"}
                </p>
                <p className="text-sm text-slate-600 truncate">
                  {staffUser.present_rank_name || "No rank assigned"}
                </p>
              </div>
            </div>
          </div>

          {/* Retirement Countdown Card */}
          {isRetired ? (
            <div className="bg-slate-100 rounded-xl p-4 sm:p-5 border border-slate-300">
              <div className="flex items-start gap-3 sm:gap-4">
                <div className="p-2 sm:p-3 rounded-xl bg-slate-600 shrink-0">
                  <Timer className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    Retirement
                  </p>
                  <p className="text-base sm:text-lg font-bold text-slate-800 mt-1">
                    Retired
                  </p>
                  <p className="text-sm text-slate-600">
                    {staffUser.retirement_date_formatted
                      ? `Since ${staffUser.retirement_date_formatted}`
                      : "Retirement date reached"}
                  </p>
                </div>
              </div>
            </div>
          ) : retirementInfo ? (
            <div className="bg-linear-to-br from-slate-100 to-slate-200 rounded-xl p-4 sm:p-5 border border-slate-300">
              <div className="flex items-start gap-3 sm:gap-4">
                <div className="p-2 sm:p-3 rounded-xl bg-linear-to-br from-slate-600 to-slate-700 shadow-md shrink-0">
                  <Timer className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    Retirement Countdown
                  </p>
                  <div className="flex items-baseline gap-1 sm:gap-2 mt-1 flex-wrap">
                    <span className="text-xl sm:text-2xl font-bold text-slate-800">
                      {retirementInfo.years}
                    </span>
                    <span className="text-xs sm:text-sm text-slate-500">
                      years
                    </span>
                    <span className="text-lg sm:text-xl font-bold text-slate-700">
                      {retirementInfo.months}
                    </span>
                    <span className="text-xs sm:text-sm text-slate-500">
                      months
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-2 truncate">
                    {retirementInfo.human_readable}
                  </p>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-300">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-xs text-slate-500">Expected Date</span>
                  <span className="font-medium text-slate-700">
                    {staffUser.retirement_date_formatted ?? "-"}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-100 rounded-xl p-4 sm:p-5 border border-slate-200">
              <div className="flex items-start gap-3 sm:gap-4">
                <div className="p-2 sm:p-3 rounded-xl bg-slate-300 shrink-0">
                  <Timer className="w-4 h-4 sm:w-5 sm:h-5 text-slate-500" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    Retirement Info
                  </p>
                  <p className="text-sm text-slate-500 mt-1">
                    Not available. Complete your profile for retirement details.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      <NewComplaintModal
        isOpen={isComplaintModalOpen}
        onClose={() => setIsComplaintModalOpen(false)}
        onSubmit={handleComplaintSubmit}
        isLoading={createComplaint.isPending}
      />
    </div>
  );
};

export default StaffDashboard;
