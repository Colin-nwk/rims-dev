import React, { useState } from "react";
import { Eye, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { openProtectedFile } from "@/lib/api/files";

interface CertificateButtonProps {
  /** Stored certificate path (education.url). */
  path: string;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Opens a private certificate in a new tab through a short-lived signed link.
 */
export const CertificateButton: React.FC<CertificateButtonProps> = ({
  path,
  className = "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ncos-green-700 bg-ncos-green-50 hover:bg-ncos-green-100 rounded-lg transition-colors disabled:opacity-60",
  children,
}) => {
  const [isOpening, setIsOpening] = useState(false);

  const handleClick = async () => {
    setIsOpening(true);
    try {
      const error = await openProtectedFile(path);
      if (error) toast.error(error);
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isOpening}
      className={className}
    >
      {children ?? (
        <>
          {isOpening ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Eye className="w-3.5 h-3.5" />
          )}
          View
        </>
      )}
    </button>
  );
};
