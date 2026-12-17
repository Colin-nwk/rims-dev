import { ExternalLink, Loader2 } from "lucide-react";
import { useSignedFileUrl } from "@/lib/api/files";

interface FilePreviewLinkProps {
  value: string;
  label?: string;
  className?: string;
  missingLabel?: string;
}

function isAbsoluteUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

const linkClass =
  "inline-flex items-center justify-center h-7 px-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-300 focus:ring-offset-2 transition-all";

/**
 * Link to an uploaded file. Stored paths get a short-lived signed link from the API
 * (documents and certificates are private); full URLs are linked as they are.
 */
export function FilePreviewLink({
  value,
  label = "View File",
  className = "",
  missingLabel = "File not available",
}: FilePreviewLinkProps) {
  const isExternal = isAbsoluteUrl(value);
  const { data: signedUrl, isLoading, isMissing, isError } = useSignedFileUrl(
    value,
    !isExternal,
  );

  if (isMissing) {
    return <span className="text-xs text-slate-500">{missingLabel}</span>;
  }

  if (!isExternal && isError) {
    return (
      <span className="text-xs text-slate-500">You cannot open this file</span>
    );
  }

  const href = isExternal ? value : signedUrl;

  if (!href) {
    return (
      <span className={`${linkClass} opacity-60 ${className}`} aria-busy={isLoading}>
        <Loader2 className="w-3 h-3 mr-1 animate-spin" />
        {label}
      </span>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`${linkClass} ${className}`}
    >
      <ExternalLink className="w-3 h-3 mr-1" />
      {label}
    </a>
  );
}
