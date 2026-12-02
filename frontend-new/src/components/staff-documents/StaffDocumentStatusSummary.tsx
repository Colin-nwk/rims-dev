import { CheckCircle, Clock, FileText, XCircle } from "lucide-react";
import type {
  StaffDocumentStatus,
  StaffDocumentStatusCounts,
} from "@/lib/api/staff-documents";
import { formatNumberWithCommas } from "@/lib/utils";

interface StaffDocumentStatusSummaryProps {
  /** Undefined while loading or after an error: counts show as "—", not 0. */
  counts?: StaffDocumentStatusCounts;
  activeTab: StaffDocumentStatus;
  onTabChange: (status: StaffDocumentStatus) => void;
}

const STATUSES: StaffDocumentStatus[] = ["pending", "verified", "rejected"];

function formatCount(value?: number): string {
  return value === undefined ? "—" : formatNumberWithCommas(value);
}

/** Total/verified/pending/rejected cards and the status tabs. */
export function StaffDocumentStatusSummary({
  counts,
  activeTab,
  onTabChange,
}: StaffDocumentStatusSummaryProps) {
  const cards = [
    {
      label: "Total Documents",
      value: counts?.all,
      icon: <FileText className="w-5 h-5 text-slate-600" />,
      iconBg: "bg-slate-100",
      text: "text-slate-900",
    },
    {
      label: "Verified",
      value: counts?.verified,
      icon: <CheckCircle className="w-5 h-5 text-emerald-600" />,
      iconBg: "bg-emerald-100",
      text: "text-emerald-600",
    },
    {
      label: "Pending",
      value: counts?.pending,
      icon: <Clock className="w-5 h-5 text-amber-600" />,
      iconBg: "bg-amber-100",
      text: "text-amber-600",
    },
    {
      label: "Rejected",
      value: counts?.rejected,
      icon: <XCircle className="w-5 h-5 text-red-600" />,
      iconBg: "bg-red-100",
      text: "text-red-600",
    },
  ];

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3"
          >
            <div className={`p-2.5 rounded-lg ${card.iconBg}`}>{card.icon}</div>
            <div>
              <p className={`text-2xl font-bold ${card.text}`}>
                {formatCount(card.value)}
              </p>
              <p className="text-xs text-slate-500">{card.label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mb-4">
        <div className="flex flex-wrap gap-1 p-1 bg-white border rounded-lg shadow-sm border-slate-200">
          {STATUSES.map((status) => {
            const isActive = activeTab === status;
            const count = counts?.[status];

            return (
              <button
                key={status}
                type="button"
                onClick={() => onTabChange(status)}
                className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-all ${
                  isActive
                    ? "bg-ncos-green-900 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {status === "pending" && <Clock className="w-4 h-4" />}
                {status === "verified" && <CheckCircle className="w-4 h-4" />}
                {status === "rejected" && <XCircle className="w-4 h-4" />}
                {status.charAt(0).toUpperCase() + status.slice(1)}
                {count !== undefined && count > 0 && (
                  <span
                    className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {formatNumberWithCommas(count)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
