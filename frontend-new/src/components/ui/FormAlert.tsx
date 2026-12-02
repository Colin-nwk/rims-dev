import type { ReactNode } from "react";
import { AlertCircle, CheckCircle, Info } from "lucide-react";

type Tone = "error" | "success" | "info";

const STYLES: Record<Tone, { box: string; icon: string; Icon: typeof Info }> = {
  error: { box: "bg-red-50 border-red-200 text-red-800", icon: "text-red-500", Icon: AlertCircle },
  success: { box: "bg-green-50 border-green-200 text-green-800", icon: "text-green-600", Icon: CheckCircle },
  info: { box: "bg-blue-50 border-blue-200 text-blue-800", icon: "text-blue-500", Icon: Info },
};

/**
 * Inline message shown inside a form. Unlike a toast it stays on screen until the next
 * attempt, and screen readers announce errors immediately.
 */
export function FormAlert({
  tone = "error",
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
}) {
  const { box, icon, Icon } = STYLES[tone];

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`p-3 sm:p-4 border rounded-lg ${box}`}
    >
      <div className="flex items-start gap-3">
        <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${icon}`} aria-hidden="true" />
        <div className="space-y-1 text-xs leading-relaxed sm:text-sm">
          {title && <p className="font-semibold">{title}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}
