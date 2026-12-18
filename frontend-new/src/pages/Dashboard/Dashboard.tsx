import { useAuth } from "@/hooks/useAuthContext";
import { getDisplayName } from "@/lib/api/auth";
import {
  Briefcase,
  Building2,
  CheckCircle,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Landmark,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  TrendingUp,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../components/ui/card";
import { useDashboardStats } from "../../lib/api/dashboard";
import type { StaffDistributionMap } from "@/lib/api/dashboard";
import { formatNumberWithCommas } from "@/lib/utils";
import { PERMISSIONS } from "@/lib/permissions";
import { getErrorMessage } from "@/lib/api/errors";
import { ROUTES } from "@/routes/constants";

function sortDistributionEntries(
  distribution: StaffDistributionMap | undefined,
): [string, number][] {
  if (!distribution) return [];
  return Object.entries(distribution).sort((a, b) => b[1] - a[1]);
}

/** Sum of counts in this breakdown — use as denominator so row shares add to 100%. */
function sumDistributionCounts(rows: [string, number][]): number {
  return rows.reduce((acc, [, c]) => acc + c, 0);
}

/** Share of one row within this table — denominator is the sum of Staff in the table so shares add to 100%. */
function formatRowShare(count: number, rowSum: number): string {
  if (rowSum <= 0) return "—";
  const pct = (count / rowSum) * 100;
  return `${pct.toFixed(1)}%`;
}

function StaffDistributionTable({
  title,
  distribution,
}: {
  title: string;
  distribution: StaffDistributionMap | undefined;
}) {
  const rows = sortDistributionEntries(distribution);
  const rowSum = sumDistributionCounts(rows);

  return (
    <Card className="border-0 bg-white shadow-lg">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">{title}</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No distribution data available.
          </p>
        ) : (
          <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3 py-2">Label</th>
                  <th className="px-3 py-2 text-right">Staff</th>
                  <th className="px-3 py-2 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map(([label, count]) => (
                  <tr key={label} className="hover:bg-slate-50/80">
                    <td className="max-w-50 truncate px-3 py-2 font-medium text-slate-800">
                      {label}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                      {formatNumberWithCommas(count)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-500">
                      {formatRowShare(count, rowSum)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const Dashboard = () => {
  const { user, hasPermission, hasAnyPermission } = useAuth();
  const { data, isLoading, error, refetch, isFetching } = useDashboardStats();

  // Only show what this administrator is allowed to open
  const canViewChangeRequests = hasAnyPermission([
    PERMISSIONS.CHANGE_REQUEST_VIEW,
    PERMISSIONS.CHANGE_REQUEST_VIEW_ALL,
  ]);
  const canViewStaff = hasPermission(PERMISSIONS.STAFF_VIEW);
  const canViewUsers = hasPermission(PERMISSIONS.USER_VIEW);
  const navigate = useNavigate();

  if (isLoading) {
    return (
      <div className="min-h-screen p-6 bg-linear-to-br from-slate-50 to-slate-100">
        <div className="mx-auto max-w-7xl">
          <div className="mb-8 animate-pulse">
            <div className="w-48 h-8 mb-2 rounded bg-slate-200"></div>
            <div className="w-64 h-4 rounded bg-slate-200"></div>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[...Array(9)].map((_, i) => (
              <div
                key={i}
                className="h-32 bg-white border rounded-xl border-slate-200 animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Nothing loaded at all: say why and offer a retry (a failed background refresh keeps the last figures)
  if (error && !data) {
    return (
      <div className="mx-auto max-w-7xl">
        <div className="mb-8">
          <h1 className="mb-2 text-3xl font-bold text-slate-800">
            Dashboard Overview
          </h1>
        </div>
        <Card className="border-red-200 bg-red-50" role="alert">
          <CardContent className="pt-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3 text-red-700">
                <XCircle className="w-5 h-5 shrink-0" />
                <p className="font-medium">
                  {getErrorMessage(error, "The dashboard could not be loaded.")}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isFetching}
              >
                <RefreshCw
                  className={`w-4 h-4 mr-2 ${isFetching ? "animate-spin" : ""}`}
                />
                Try again
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const stats = data?.data;
  const staffTotals = stats?.staff;
  const changeRequests = stats?.change_requests;
  const changeRequestTotal = changeRequests?.total || 0;
  const shareOfRequests = (count: number) =>
    `${((count / (changeRequestTotal || 1)) * 100).toFixed(0)}%`;

  // Cards for sections the server left out (no permission) are not shown
  const statCards = [
    ...(staffTotals
      ? [
          {
            title: "Total Staff",
            value: staffTotals.total,
            subtitle: `${formatNumberWithCommas(staffTotals.active)} active`,
            icon: Users,
            gradient: "from-blue-500 to-blue-600",
            bgGradient: "from-blue-50 to-blue-100",
            textColor: "text-blue-600",
          },
          {
            title: "Active Staff",
            value: staffTotals.active,
            subtitle: `${((staffTotals.active / (staffTotals.total || 1)) * 100).toFixed(1)}% of total`,
            icon: UserCheck,
            gradient: "from-green-500 to-green-600",
            bgGradient: "from-green-50 to-green-100",
            textColor: "text-green-600",
          },
        ]
      : []),
    ...(stats?.users
      ? [
          {
            title: "Admin Users",
            value: stats.users.total,
            subtitle: "Total Admin users",
            icon: Users,
            gradient: "from-purple-500 to-purple-600",
            bgGradient: "from-purple-50 to-purple-100",
            textColor: "text-purple-600",
          },
        ]
      : []),
    {
      title: "Zones",
      value: stats?.zones || 0,
      subtitle: "Geographic zones",
      icon: MapIcon,
      gradient: "from-amber-500 to-amber-600",
      bgGradient: "from-amber-50 to-amber-100",
      textColor: "text-amber-600",
    },
    {
      title: "States",
      value: stats?.states || 0,
      subtitle: "States covered",
      icon: MapPin,
      gradient: "from-cyan-500 to-cyan-600",
      bgGradient: "from-cyan-50 to-cyan-100",
      textColor: "text-cyan-600",
    },
    {
      title: "Custodial Centers",
      value: stats?.prisons || 0,
      subtitle: "Total centers",
      icon: Building2,
      gradient: "from-slate-500 to-slate-600",
      bgGradient: "from-slate-50 to-slate-100",
      textColor: "text-slate-600",
    },
    {
      title: "Work Distributions",
      value: stats?.work_distributions ?? 0,
      subtitle: "Posting types you can assign",
      icon: Briefcase,
      gradient: "from-teal-500 to-teal-600",
      bgGradient: "from-teal-50 to-teal-100",
      textColor: "text-teal-600",
    },
    {
      title: "Directorates",
      value: stats?.directorates ?? 0,
      subtitle: "Organizational pillars on file",
      icon: Landmark,
      gradient: "from-rose-500 to-rose-600",
      bgGradient: "from-rose-50 to-rose-100",
      textColor: "text-rose-600",
    },
    {
      title: "Training Institutes",
      value: stats?.training_schools ?? 0,
      subtitle: "Schools & academies in the roster",
      icon: GraduationCap,
      gradient: "from-violet-500 to-violet-600",
      bgGradient: "from-violet-50 to-violet-100",
      textColor: "text-violet-600",
    },
  ];

  return (
    <div>
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="mb-8">
          <h1 className="mb-2 text-3xl font-bold text-slate-800">
            Dashboard Overview
          </h1>
          <p className="text-slate-600">
            Welcome back {getDisplayName(user)}! Here's what's happening with
            your system today.
          </p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 gap-6 mb-8 md:grid-cols-2 lg:grid-cols-3">
          {statCards.map((stat) => {
            const Icon = stat.icon;
            const showButton =
              (stat.title === "Total Staff" && canViewStaff) ||
              (stat.title === "Admin Users" && canViewUsers);

            return (
              <Card
                key={stat.title}
                className="relative overflow-hidden transition-all duration-300 bg-white border-0 shadow-lg hover:shadow-xl hover:-translate-y-1 group"
              >
                <div
                  className={`absolute inset-0 bg-linear-to-br ${stat.bgGradient} opacity-40 group-hover:opacity-60 transition-opacity duration-300`}
                />
                <CardHeader className="relative pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <CardDescription className="mb-1 text-xs font-medium tracking-wider uppercase text-slate-500">
                        {stat.title}
                      </CardDescription>
                      <CardTitle className="text-4xl font-bold text-slate-800">
                        {formatNumberWithCommas(stat.value)}
                      </CardTitle>
                    </div>
                    <div
                      className={`p-3 rounded-xl bg-linear-to-br ${stat.gradient} shadow-lg`}
                    >
                      <Icon className="w-6 h-6 text-white" />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="relative pt-0">
                  <div
                    className={`flex items-center gap-1 mb-3 ${stat.textColor}`}
                  >
                    <TrendingUp className="w-4 h-4" />
                    <p className="text-sm font-medium">{stat.subtitle}</p>
                  </div>
                  {showButton && (
                    <Button
                      onClick={() =>
                        navigate(
                          stat.title === "Total Staff"
                            ? ROUTES.STAFF_DIRECTORY
                            : ROUTES.ADMIN_USERS_DIRECTORY,
                        )
                      }
                      variant="outline"
                      size="sm"
                    >
                      <Eye className="w-3 h-3 mr-2" />
                      View {stat.title === "Total Staff" ? "Staff" : "Users"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Staff distribution breakdown (from staff FKs) */}
        {stats?.staff_distributions && (
          <div className="mb-8">
            <h2 className="mb-4 text-xl font-semibold text-slate-800">
              Staff distribution
            </h2>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <StaffDistributionTable
                title="By work distribution"
                distribution={stats.staff_distributions.work_distributions}
              />
              <StaffDistributionTable
                title="By directorate"
                distribution={stats.staff_distributions.directorates}
              />
              <StaffDistributionTable
                title="By training institute"
                distribution={stats.staff_distributions.training_schools}
              />
            </div>
          </div>
        )}

        {/* Change Requests Section (hidden without change request view access) */}
        {canViewChangeRequests && changeRequests && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Change Requests Overview */}
            <Card className="relative overflow-hidden bg-white border-0 shadow-lg">
              <div className="absolute inset-0 opacity-50 bg-linear-to-br from-indigo-50 to-indigo-100" />
              <CardHeader className="relative">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-3 shadow-lg rounded-xl bg-linear-to-br from-indigo-500 to-indigo-600">
                    <FileText className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <CardTitle className="text-2xl">Change Requests</CardTitle>
                    <CardDescription>Total submissions</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="relative">
                <div className="mb-2 text-5xl font-bold text-indigo-600">
                  {formatNumberWithCommas(changeRequestTotal)}
                </div>
                <p className="mb-4 text-sm text-slate-600">
                  Requests tracked in the system
                </p>
                <Button
                  onClick={() => navigate(ROUTES.APPROVALS)}
                  className="bg-indigo-600 hover:bg-indigo-700"
                >
                  <Eye className="w-4 h-4 mr-2" />
                  View All Approvals
                </Button>
              </CardContent>
            </Card>

            {/* Change Requests Breakdown */}
            <Card className="bg-white border-0 shadow-lg">
              <CardHeader>
                <CardTitle>Request Status Breakdown</CardTitle>
                <CardDescription>Current status distribution</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-4 border rounded-lg bg-amber-50 border-amber-200">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-amber-500">
                        <Clock className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-600">
                          Pending
                        </p>
                        <p className="text-2xl font-bold text-amber-600">
                          {formatNumberWithCommas(changeRequests.pending)}
                        </p>
                      </div>
                    </div>
                    <div className="text-xs text-right text-slate-500">
                      {shareOfRequests(changeRequests.pending)}
                    </div>
                  </div>
                  <Button
                    onClick={() => navigate(`${ROUTES.APPROVALS}`)}
                    variant="outline"
                    size="sm"
                    className="border-amber-300 text-amber-700 hover:bg-amber-100"
                  >
                    <Eye className="w-3 h-3 mr-2" />
                    View Pending
                  </Button>
                </div>

                <div className="p-4 border border-green-200 rounded-lg bg-green-50">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-green-500 rounded-lg">
                        <CheckCircle className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-600">
                          Approved
                        </p>
                        <p className="text-2xl font-bold text-green-600">
                          {formatNumberWithCommas(changeRequests.approved)}
                        </p>
                      </div>
                    </div>
                    <div className="text-xs text-right text-slate-500">
                      {shareOfRequests(changeRequests.approved)}
                    </div>
                  </div>
                  <Button
                    onClick={() => navigate(`${ROUTES.APPROVALS}?status=approved`)}
                    variant="outline"
                    size="sm"
                    className="border-green-300 text-green-700 hover:bg-green-100"
                  >
                    <Eye className="w-3 h-3 mr-2" />
                    View Approved
                  </Button>
                </div>

                <div className="p-4 border border-red-200 rounded-lg bg-red-50">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-red-500 rounded-lg">
                        <XCircle className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-600">
                          Rejected
                        </p>
                        <p className="text-2xl font-bold text-red-600">
                          {formatNumberWithCommas(changeRequests.rejected)}
                        </p>
                      </div>
                    </div>
                    <div className="text-xs text-right text-slate-500">
                      {shareOfRequests(changeRequests.rejected)}
                    </div>
                  </div>
                  <Button
                    onClick={() => navigate(`${ROUTES.APPROVALS}?status=rejected`)}
                    variant="outline"
                    size="sm"
                    className="border-red-300 text-red-700 hover:bg-red-100"
                  >
                    <Eye className="w-3 h-3 mr-2" />
                    View Rejected
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
