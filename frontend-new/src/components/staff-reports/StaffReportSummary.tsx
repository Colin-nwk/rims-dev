import { useState } from "react";
import type { Breakdown, StaffReportSummary } from "@/lib/api/staff-reports";
import {
  BadgeCheck,
  Clock3,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";

const cards = [
  { key: "total_staff", label: "Total staff", hint: "All staff matching the filters", icon: Users, color: "bg-blue-50 text-blue-700" },
  { key: "active_staff", label: "Active", hint: "Active accounts", icon: UserCheck, color: "bg-emerald-50 text-emerald-700" },
  { key: "inactive_staff", label: "Inactive", hint: "Inactive or suspended accounts", icon: UserX, color: "bg-amber-50 text-amber-700" },
  { key: "verified_staff", label: "Verified", hint: "Verified staff records", icon: BadgeCheck, color: "bg-violet-50 text-violet-700" },
  { key: "with_roles", label: "With roles", hint: "Staff with at least one admin role", icon: ShieldCheck, color: "bg-cyan-50 text-cyan-700" },
  { key: "never_logged_in", label: "Never logged in", hint: "Staff who have never signed in", icon: Clock3, color: "bg-slate-100 text-slate-700" },
] as const;

const completenessLabels: Record<string, string> = {
  missing_email: "Work email",
  missing_photo: "Photo",
  missing_date_of_birth: "Date of birth",
  missing_rank: "Present rank",
  missing_location: "Posting",
};

const VISIBLE_ITEMS = 8;

function BreakdownList({ title, items }: { title: string; items: Breakdown }) {
  const [expanded, setExpanded] = useState(false);
  const sorted = [...items].sort((left, right) => right.count - left.count);
  const visible = expanded ? sorted : sorted.slice(0, VISIBLE_ITEMS);
  const hidden = sorted.length - VISIBLE_ITEMS;
  const max = Math.max(...items.map((item) => item.count), 1);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h3 className="mb-4 font-semibold text-slate-900">{title}</h3>
      <div className="space-y-3">
        {visible.map((item) => (
          <div key={item.label}>
            <div className="mb-1 flex items-baseline gap-3 text-sm">
              <span className="min-w-0 flex-1 truncate text-slate-600" title={item.label}>
                {item.label}
              </span>
              <span className="whitespace-nowrap font-medium tabular-nums text-slate-900">
                {item.count.toLocaleString()}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-ncos-green-600"
                style={{ width: `${(item.count / max) * 100}%` }}
              />
            </div>
          </div>
        ))}
        {items.length === 0 ? (
          <p className="text-sm text-slate-500">No data in this population.</p>
        ) : null}
        {hidden > 0 ? (
          <button
            type="button"
            onClick={() => setExpanded((open) => !open)}
            className="text-xs font-semibold text-ncos-green-700 hover:text-ncos-green-900"
            aria-expanded={expanded}
          >
            {expanded ? "Show less" : `+${hidden} more`}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function CompletenessCard({ summary }: { summary: StaffReportSummary }) {
  const entries = Object.entries(summary.data_completeness ?? {});
  const total = summary.total_staff || 1;

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h3 className="font-semibold text-slate-900">Missing data</h3>
      <p className="mb-4 text-xs text-slate-500">Staff without each field</p>
      <dl className="space-y-2.5">
        {entries.map(([key, count]) => (
          <div key={key} className="flex items-baseline gap-3 text-sm">
            <dt className="min-w-0 flex-1 truncate text-slate-600">
              {completenessLabels[key] ?? key}
            </dt>
            <dd className="whitespace-nowrap tabular-nums">
              <span className="font-medium text-slate-900">{count.toLocaleString()}</span>
              <span className="ml-1.5 text-xs text-slate-500">
                {Math.round((count / total) * 100)}%
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Statistics tab. Sized by its container, because the filter sidebar changes the width. */
export function StaffReportSummaryView({ summary }: { summary: StaffReportSummary }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @5xl:grid-cols-6">
        {cards.map(({ key, label, hint, icon: Icon, color }) => (
          <div
            key={key}
            className="min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
            title={hint}
          >
            <div className={`mb-3 flex h-9 w-9 items-center justify-center rounded-lg ${color}`}>
              <Icon className="h-5 w-5" />
            </div>
            <p className="truncate text-2xl font-bold tabular-nums text-slate-900">
              {summary[key].toLocaleString()}
            </p>
            <p className="truncate whitespace-nowrap text-xs text-slate-500">{label}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
        <BreakdownList title="By posting" items={summary.by_posting_category ?? []} />
        <BreakdownList title="By account status" items={summary.by_status} />
        <BreakdownList title="By staff status" items={summary.by_staff_status ?? []} />
        <BreakdownList title="By rank" items={summary.by_rank} />
        <BreakdownList
          title="By level"
          items={(summary.by_level ?? []).map((item) => ({
            ...item,
            label: /^\d+$/.test(item.label) ? `Level ${item.label}` : item.label,
          }))}
        />
        <BreakdownList title="By directorate" items={summary.by_directorate} />
        <BreakdownList title="By department" items={summary.by_department ?? []} />
        <BreakdownList title="By sex" items={summary.by_gender ?? []} />
        <CompletenessCard summary={summary} />
      </div>
    </div>
  );
}
