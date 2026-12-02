import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The file picked in a form plus an object URL preview for images only.
 * The URL is revoked when the file changes and on unmount.
 */
export function useFilePreview() {
  const [file, setFileState] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);

  const setFile = useCallback((next: File | null) => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    const url =
      next && next.type.startsWith("image/") ? URL.createObjectURL(next) : null;
    urlRef.current = url;
    setFileState(next);
    setPreviewUrl(url);
  }, []);

  useEffect(() => {
    const urls = urlRef;
    return () => {
      if (urls.current) {
        URL.revokeObjectURL(urls.current);
        urls.current = null;
      }
    };
  }, []);

  return { file, previewUrl, setFile };
}
